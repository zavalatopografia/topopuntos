package mx.bajadadepuntos.app

import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import java.io.IOException
import java.util.UUID

/**
 * Conexión Bluetooth clásica (puerto serie SPP) con la estación total o la libreta.
 * Lee lo que manda el equipo y lo entrega línea por línea a la interfaz.
 * Funciona con cualquier marca que transmita por Bluetooth serie: STEC, Sokkia,
 * Leica, Topcon, Ruide, Sanding, South y similares.
 */
@SuppressLint("MissingPermission")
class BtLink(
    private val context: Context,
    private val address: String,
    private val listener: Listener
) : Thread("BtLink") {

    interface Listener {
        fun onStatus(status: String, message: String)
        fun onLine(line: String)
    }

    companion object {
        private val SPP: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
        private const val IDLE_FLUSH_MS = 400L
        // una línea nunca pasa de esto: si el equipo manda sin saltos de línea, se manda en pedazos (no llena la memoria)
        private const val MAX_LINE = 65_536
    }

    @Volatile private var socket: BluetoothSocket? = null
    @Volatile private var closed = false

    override fun run() {
        listener.onStatus("connecting", "")
        val adapter = context.getSystemService(BluetoothManager::class.java)?.adapter
        if (adapter == null) {
            listener.onStatus("error", "Este teléfono no tiene Bluetooth.")
            return
        }
        val device = try { adapter.getRemoteDevice(address) } catch (e: Exception) {
            listener.onStatus("error", "Dirección de equipo no válida.")
            return
        }
        val name = try { device.name ?: address } catch (e: SecurityException) { address }
        try { adapter.cancelDiscovery() } catch (_: Exception) { }

        val s = tryConnect(device)
        if (s == null) {
            if (!closed) listener.onStatus(
                "error",
                "No se pudo conectar con $name. Revisa que la estación esté encendida, con Bluetooth activo y sin otra libreta conectada."
            )
            return
        }
        socket = s
        listener.onStatus("connected", name)

        val line = StringBuilder()
        var lastByte = System.currentTimeMillis()
        val buf = ByteArray(1024)
        try {
            val input = s.inputStream
            while (!closed) {
                if (input.available() <= 0) {
                    if (line.isNotEmpty() && System.currentTimeMillis() - lastByte > IDLE_FLUSH_MS) {
                        emit(line)
                    }
                    Thread.sleep(30)
                    continue
                }
                val n = input.read(buf)
                if (n < 0) break
                lastByte = System.currentTimeMillis()
                for (i in 0 until n) {
                    val c = (buf[i].toInt() and 0xFF).toChar()
                    when (c) {
                        '\r', '\n', '\u0003', '\u0004' -> emit(line)
                        '\u0002', '\u0000' -> { }
                        else -> { line.append(c); if (line.length >= MAX_LINE) emit(line) }
                    }
                }
            }
        } catch (e: IOException) {
            // se cortó la conexión
        } catch (e: InterruptedException) {
            // cierre normal
        }
        if (line.isNotEmpty()) emit(line)
        if (!closed) listener.onStatus("disconnected", "Se perdió la conexión con $name")
        closeSocket()
    }

    private fun emit(line: StringBuilder) {
        if (line.isNotBlank()) listener.onLine(line.toString())
        line.setLength(0)
    }

    private fun tryConnect(device: BluetoothDevice): BluetoothSocket? {
        val attempts: List<() -> BluetoothSocket> = listOf(
            { device.createRfcommSocketToServiceRecord(SPP) },
            { device.createInsecureRfcommSocketToServiceRecord(SPP) },
            // Muchos equipos (sobre todo de marcas chinas) solo responden en el canal 1.
            { device.javaClass.getMethod("createRfcommSocket", Int::class.javaPrimitiveType).invoke(device, 1) as BluetoothSocket }
        )
        for (make in attempts) {
            if (closed) return null
            var s: BluetoothSocket? = null
            try {
                s = make()
                s.connect()
                return s
            } catch (e: Exception) {
                try { s?.close() } catch (_: Exception) { }
            }
        }
        return null
    }

    private val escritura = Any()

    /** Manda un comando a la estación (por ejemplo, las órdenes GeoCOM de Leica). */
    fun write(text: String) {
        val bytes = text.toByteArray(Charsets.ISO_8859_1)
        Thread { writeBytes(bytes, bytes.size) }.start()
    }

    /**
     * Manda bytes tal cual al equipo (las correcciones RTCM que llegan por NTRIP), en orden y sin mezclarse con
     * otros envíos. Regresa false si no hay conexión.
     */
    fun writeBytes(bytes: ByteArray, n: Int): Boolean {
        val s = socket ?: return false
        return try {
            synchronized(escritura) {
                s.outputStream.write(bytes, 0, n)
                s.outputStream.flush()
            }
            true
        } catch (_: Exception) { false }
    }

    fun close() {
        closed = true
        closeSocket()
        interrupt()
    }

    private fun closeSocket() {
        try { socket?.close() } catch (_: Exception) { }
        socket = null
    }
}
