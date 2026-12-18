package mx.bajadadepuntos.app

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory

/**
 * Cliente NTRIP: se conecta al caster por internet y pasa las correcciones (RTCM) al receptor GNSS por el
 * Bluetooth (sink). La petición la arma la interfaz (js/lib/ntrip.js) y aquí solo se manda tal cual.
 * Con [soloTabla] pide la lista de puntos de montaje y la regresa completa como texto.
 * Si el punto de montaje pide la posición (red VRS), manda la última GGA del receptor cada 10 s.
 */
class NtripLink(
    private val host: String,
    private val port: Int,
    private val request: String,
    private val soloTabla: Boolean,
    private val sink: (ByteArray, Int) -> Unit,
    private val listener: Listener,
    /** NTRIP sobre TLS (casters que lo ofrecen, p. ej. puerto 2102 o 443): usuario y contraseña viajan cifrados. */
    private val tls: Boolean = false
) : Thread("NtripLink") {

    interface Listener {
        /** estado: conectando, respuesta (encabezado), datos (bytes recibidos), tabla (texto), cerrado, error */
        fun onNtrip(estado: String, texto: String)
    }

    @Volatile private var socket: Socket? = null
    @Volatile private var closed = false
    @Volatile var gga: String? = null

    override fun run() {
        listener.onNtrip("conectando", "")
        try {
            val crudo = Socket()
            socket = crudo
            crudo.connect(InetSocketAddress(host, port), 10_000)
            val s: Socket = if (tls) {
                // TLS con el nombre del caster (SNI) y su certificado revisado contra ese nombre
                val ssl = (SSLSocketFactory.getDefault() as SSLSocketFactory).createSocket(crudo, host, port, true) as SSLSocket
                ssl.sslParameters = ssl.sslParameters.apply { endpointIdentificationAlgorithm = "HTTPS" }
                ssl.soTimeout = 15_000
                ssl.startHandshake()
                if (!HttpsURLConnection.getDefaultHostnameVerifier().verify(host, ssl.session)) throw IOException("El certificado del caster no es de $host.")
                ssl
            } else crudo
            socket = s
            s.soTimeout = 30_000
            val out = s.getOutputStream()
            out.write(request.toByteArray(Charsets.ISO_8859_1))
            out.flush()
            val input = s.getInputStream()

            val primera = leerLinea(input)
            val encabezado = StringBuilder(primera).append("\r\n")
            val esIcy = primera.startsWith("ICY", ignoreCase = true)
            if (!esIcy && primera.startsWith("HTTP/", ignoreCase = true)) {
                var lineas = 0
                while (lineas++ < 100) {   // tope: un caster malo no llena la memoria con encabezados sin fin
                    val l = leerLinea(input)
                    if (l.isEmpty()) break
                    encabezado.append(l).append("\r\n")
                }
            }
            val texto = encabezado.toString()
            listener.onNtrip("respuesta", texto)
            val bien = esIcy && primera.contains("200") ||
                Regex("^HTTP/\\d\\.\\d\\s+200", RegexOption.IGNORE_CASE).containsMatchIn(primera) &&
                !texto.contains("sourcetable", ignoreCase = true)
            val chunked = texto.contains(Regex("transfer-encoding:\\s*chunked", RegexOption.IGNORE_CASE))
            val datos: InputStream = if (chunked) Desfragmentar(input) else input

            if (soloTabla || !bien) {
                // la lista (o un error): se lee todo, hasta 1 MB
                val todo = ByteArrayOutputStream()
                val buf = ByteArray(4096)
                while (!closed && todo.size() < 1_048_576) {
                    val n = try { datos.read(buf) } catch (e: SocketTimeoutException) { -1 }
                    if (n < 0) break
                    todo.write(buf, 0, n)
                    if (todo.toString("ISO-8859-1").contains("ENDSOURCETABLE")) break
                }
                listener.onNtrip("tabla", texto + "\r\n" + todo.toString("ISO-8859-1"))
                return
            }

            var total = 0L
            var ultimoAviso = 0L
            var ultimaGga = 0L
            val buf = ByteArray(4096)
            while (!closed) {
                val ahora = System.currentTimeMillis()
                val g = gga
                if (g != null && ahora - ultimaGga > 10_000) {
                    out.write((g.trim() + "\r\n").toByteArray(Charsets.ISO_8859_1))
                    out.flush()
                    ultimaGga = ahora
                }
                val n = try { datos.read(buf) } catch (e: SocketTimeoutException) {
                    listener.onNtrip("error", "El caster dejó de mandar correcciones.")
                    break
                }
                if (n < 0) break
                if (n > 0) { sink(buf, n); total += n }
                if (ahora - ultimoAviso > 1000) { listener.onNtrip("datos", total.toString()); ultimoAviso = ahora }
            }
            if (!closed) listener.onNtrip("cerrado", "El caster cerró la conexión.")
        } catch (e: javax.net.ssl.SSLException) {
            if (!closed) listener.onNtrip("error", "La conexión segura (TLS) con $host:$port falló: ese puerto no la tiene o el certificado no es válido.")
        } catch (e: IOException) {
            if (!closed) listener.onNtrip("error", "No se pudo conectar con $host:$port (${e.message ?: "sin respuesta"}).")
        } catch (e: Exception) {
            if (!closed) listener.onNtrip("error", "Error de NTRIP: ${e.message}")
        } finally {
            cerrarSocket()
        }
    }

    private fun leerLinea(input: InputStream): String {
        val sb = StringBuilder()
        while (sb.length < 8192) {
            val c = input.read()
            if (c < 0) break
            if (c == '\n'.code) break
            if (c != '\r'.code) sb.append(c.toChar())
        }
        return sb.toString()
    }

    fun close() {
        closed = true
        cerrarSocket()
        interrupt()
    }

    private fun cerrarSocket() {
        try { socket?.close() } catch (_: Exception) { }
        socket = null
    }

    /** Quita los encabezados de tamaño de "Transfer-Encoding: chunked" (NTRIP 2.0). */
    private class Desfragmentar(private val input: InputStream) : InputStream() {
        private var resto = 0
        private var fin = false

        private fun linea(): String {
            val sb = StringBuilder()
            while (sb.length < 8192) {   // tope, como leerLinea: el tamaño de un pedazo nunca es tan largo
                val c = input.read()
                if (c < 0) { fin = true; break }
                if (c == '\n'.code) break
                if (c != '\r'.code) sb.append(c.toChar())
            }
            return sb.toString()
        }

        private fun siguiente(): Boolean {
            if (fin) return false
            var l = linea()
            if (l.isEmpty() && !fin) l = linea()          // el CRLF que cierra el pedazo anterior
            val tam = l.substringBefore(';').trim().toIntOrNull(16) ?: run { fin = true; return false }
            if (tam == 0) { fin = true; return false }
            resto = tam
            return true
        }

        override fun read(): Int {
            if (resto == 0 && !siguiente()) return -1
            val c = input.read()
            if (c < 0) { fin = true; return -1 }
            resto--
            return c
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (resto == 0 && !siguiente()) return -1
            val n = input.read(b, off, minOf(len, resto))
            if (n < 0) { fin = true; return -1 }
            resto -= n
            return n
        }
    }
}
