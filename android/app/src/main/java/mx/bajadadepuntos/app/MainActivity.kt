package mx.bajadadepuntos.app

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

class MainActivity : ComponentActivity() {

    companion object {
        /** Repositorio de GitHub donde están los instaladores (Releases): para el aviso de versión nueva. */
        const val REPO = "zavalatopografia/topopuntos"
    }

    private lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var link: BtLink? = null
    private var ntrip: NtripLink? = null
    @Volatile private var ntripTls = false
    private var hayInternet = false
    private var redCallback: ConnectivityManager.NetworkCallback? = null
    private var paginaLista = false
    private var versionRevisada = false

    private val pickFile = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        fileCallback?.onReceiveValue(if (uri != null) arrayOf(uri) else null)
        fileCallback = null
    }

    private val askBluetooth = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        if (result.values.all { it }) {
            js("window.onBtStatus&&window.onBtStatus('permission_granted','')")
        } else {
            js("window.onBtStatus&&window.onBtStatus('error'," +
                JSONObject.quote("Sin permiso de Bluetooth no se puede conectar a la estación. Actívalo en Ajustes → Apps → Bajada de Puntos → Permisos.") + ")")
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = 0xFF0E2747.toInt()

        web = WebView(this)
        setContentView(web)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            // una página file:// no puede leer otros archivos ni pedir cosas a otros sitios (ya es así desde Android 4.1)
            @Suppress("DEPRECATION") allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION") allowUniversalAccessFromFileURLs = false
        }
        web.addJavascriptInterface(Bridge(), "Estacion")
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String) {
                paginaLista = true
                buscarVersionNueva()
            }
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                if (url.scheme == "http" || url.scheme == "https") {
                    try { startActivity(Intent(Intent.ACTION_VIEW, url)) } catch (_: Exception) { }
                    return true
                }
                // dentro solo se abre la app misma; otra dirección (file:, content:, data:…) recibiría el puente Estacion
                return !url.toString().startsWith("file:///android_asset/www/")
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: WebChromeClient.FileChooserParams
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                return try {
                    pickFile.launch(arrayOf("*/*"))
                    true
                } catch (e: Exception) {
                    fileCallback = null
                    false
                }
            }
        }

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl("file:///android_asset/www/index.html")
        vigilarInternet()

        // Atrás: la web guarda en su historia cada parte de la app (Puntos, Croquis, Cálculos…) y el cálculo abierto
        // (js/ui/movil.js), así que "atrás" regresa ahí; cuando ya no hay a dónde regresar, la app se va al fondo
        // (como las demás apps de Android) sin perder lo que está abierto.
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
            }
        })
    }

    /** Avisa a la web si hay internet (window.onInternet), para poner en gris las opciones que lo necesitan. */
    private fun vigilarInternet() {
        val cm = getSystemService(ConnectivityManager::class.java) ?: return
        fun conInternet(n: Network?): Boolean {
            val c = n?.let { cm.getNetworkCapabilities(it) } ?: return false
            return c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        }
        hayInternet = conInternet(cm.activeNetwork)
        val cb = object : ConnectivityManager.NetworkCallback() {
            override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
                avisarInternet(caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                    caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED))
            }
            override fun onLost(network: Network) { avisarInternet(conInternet(cm.activeNetwork)) }
        }
        try { cm.registerDefaultNetworkCallback(cb); redCallback = cb } catch (_: Exception) { }
    }

    private fun avisarInternet(si: Boolean) {
        hayInternet = si
        runOnUiThread { web.setNetworkAvailable(si) }
        js("window.onInternet&&window.onInternet(" + si + ")")
        buscarVersionNueva()
    }

    /**
     * Una vez por sesión, si hay internet: pregunta a GitHub cuál es la versión más nueva (la etiqueta v1.0.1 de Releases);
     * si es más nueva que este APK, la web muestra el aviso (window.onVersionNueva, js/ui/descargar.js).
     * Sin internet o si falla, no pasa nada: la app sigue igual.
     */
    private fun buscarVersionNueva() {
        if (versionRevisada || !hayInternet || !paginaLista) return
        versionRevisada = true
        Thread {
            try {
                val c = java.net.URL("https://api.github.com/repos/$REPO/releases/latest").openConnection() as java.net.HttpURLConnection
                c.connectTimeout = 8000
                c.readTimeout = 8000
                c.setRequestProperty("User-Agent", "TopoPuntos")
                c.setRequestProperty("Accept", "application/vnd.github+json")
                if (c.responseCode == 200) {
                    val tag = JSONObject(c.inputStream.bufferedReader().use { it.readText() }).optString("tag_name").trim()
                    if (codigoVersion(tag) > versionApp()) {
                        val info = JSONObject().put("version", tag.removePrefix("v")).put("actual", nombreVersion())
                            .put("url", "https://github.com/$REPO/releases/latest")
                        js("window.onVersionNueva&&window.onVersionNueva($info)")
                    }
                }
                c.disconnect()
            } catch (_: Exception) { }
        }.start()
    }

    /**
     * Código de la etiqueta de GitHub, igual que versionCode (js/datos/novedades.js): "v1.2.3" → 10203.
     * Las etiquetas viejas ("v56") dan 56. Si no se entiende, 0 (no se avisa).
     */
    private fun codigoVersion(tag: String): Int {
        Regex("^v?(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\$").find(tag)?.let { m ->
            val (a, b, c) = m.destructured
            val menor = b.toIntOrNull() ?: return 0
            val parche = c.toIntOrNull() ?: return 0
            if (menor > 99 || parche > 99) return 0
            return (a.toIntOrNull() ?: return 0) * 10000 + menor * 100 + parche
        }
        return Regex("^v?(\\d+)\$").find(tag)?.groupValues?.get(1)?.toIntOrNull() ?: 0
    }

    /** La versión de este APK como se muestra (1.0.0). */
    private fun nombreVersion(): String = try {
        packageManager.getPackageInfo(packageName, 0).versionName ?: ""
    } catch (_: Exception) { "" }

    @Suppress("DEPRECATION")
    private fun versionApp(): Int = try {
        val i = packageManager.getPackageInfo(packageName, 0)
        if (Build.VERSION.SDK_INT >= 28) i.longVersionCode.toInt() else i.versionCode
    } catch (_: Exception) { 0 }

    private val ntripListener = object : NtripLink.Listener {
        override fun onNtrip(estado: String, texto: String) {
            js("window.onNtrip&&window.onNtrip(" + JSONObject.quote(estado) + "," + JSONObject.quote(texto) + ")")
        }
    }

    private fun pararNtrip() {
        ntrip?.close()
        ntrip = null
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onDestroy() {
        pararNtrip()
        redCallback?.let { try { getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(it) } catch (_: Exception) { } }
        link?.close()
        link = null
        super.onDestroy()
    }

    private fun js(code: String) = runOnUiThread { web.evaluateJavascript(code, null) }

    private fun hasBluetoothPermission(): Boolean =
        Build.VERSION.SDK_INT < 31 ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED

    private val btListener = object : BtLink.Listener {
        override fun onStatus(status: String, message: String) {
            if (status == "disconnected") pararNtrip()
            runOnUiThread {
                if (status == "connected") window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
            js("window.onBtStatus&&window.onBtStatus(" + JSONObject.quote(status) + "," + JSONObject.quote(message) + ")")
        }

        override fun onLine(line: String) {
            js("window.onBtLine&&window.onBtLine(" + JSONObject.quote(line) + ")")
        }
    }

    private fun errJson(msg: String) = JSONObject().put("error", msg).toString()

    /** Funciones que la interfaz (index.html) puede llamar como window.Estacion.* */
    inner class Bridge {

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        fun listPaired(): String {
            if (!hasBluetoothPermission()) {
                runOnUiThread { askBluetooth.launch(arrayOf(Manifest.permission.BLUETOOTH_CONNECT)) }
                return errJson("Acepta el permiso de Bluetooth que aparece en pantalla.")
            }
            val adapter = getSystemService(BluetoothManager::class.java)?.adapter
                ?: return errJson("Este teléfono no tiene Bluetooth.")
            if (!adapter.isEnabled) return errJson("Enciende el Bluetooth del teléfono y vuelve a tocar \"Conectar estación\".")
            val list = JSONArray()
            return try {
                adapter.bondedDevices.sortedBy { it.name ?: "" }.forEach {
                    list.put(JSONObject().put("name", it.name ?: "").put("address", it.address))
                }
                list.toString()
            } catch (e: SecurityException) {
                errJson("Falta el permiso de Bluetooth.")
            }
        }

        @JavascriptInterface
        fun connect(address: String) {
            link?.close()
            link = BtLink(this@MainActivity, address, btListener).also { it.start() }
        }

        @JavascriptInterface
        fun disconnect() {
            pararNtrip()
            link?.close()
            link = null
            runOnUiThread { window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
        }

        @JavascriptInterface
        fun write(text: String) {
            link?.write(text)
        }

        /** Si hay internet ahora (la web lo pregunta al abrir). */
        @JavascriptInterface
        fun internet(): Boolean = hayInternet

        /**
         * Correcciones NTRIP: la petición la arma la web (js/lib/ntrip.js). Lo que llega del caster se manda al
         * receptor por el Bluetooth. El estado se avisa con window.onNtrip(estado, texto).
         */
        /** Conexión segura (TLS) para el siguiente ntripConectar / ntripTabla. */
        @JavascriptInterface
        fun ntripSeguro(si: Boolean) { ntripTls = si }

        @JavascriptInterface
        fun ntripConectar(host: String, puerto: Int, peticion: String) {
            pararNtrip()
            if (!pareceNtrip(host, puerto, peticion)) { ntripListener.onNtrip("error", "Revisa el servidor y el puerto del caster."); return }
            if (!hayInternet) { ntripListener.onNtrip("error", "Necesitas internet para recibir correcciones."); return }
            if (link == null) { ntripListener.onNtrip("error", "Primero conecta el receptor GNSS por Bluetooth."); return }
            ntrip = NtripLink(host, puerto, peticion, false, { b, n ->
                if (link?.writeBytes(b, n) != true) {
                    ntripListener.onNtrip("error", "No se pudieron pasar las correcciones al receptor: se cortó el Bluetooth.")
                    pararNtrip()
                }
            }, ntripListener, ntripTls).also { it.start() }
        }

        /** Pide la lista de puntos de montaje del caster; llega en window.onNtrip('tabla', texto). */
        @JavascriptInterface
        fun ntripTabla(host: String, puerto: Int, peticion: String) {
            if (!pareceNtrip(host, puerto, peticion)) { ntripListener.onNtrip("error", "Revisa el servidor y el puerto del caster."); return }
            if (!hayInternet) { ntripListener.onNtrip("error", "Necesitas internet para pedir la lista."); return }
            NtripLink(host, puerto, peticion, true, { _, _ -> }, ntripListener, ntripTls).start()
        }

        /** La última posición del receptor (renglón GGA): la piden las redes VRS. */
        @JavascriptInterface
        fun ntripGga(linea: String) {
            ntrip?.gga = linea
        }

        @JavascriptInterface
        fun ntripDesconectar() {
            pararNtrip()
            ntripListener.onNtrip("cerrado", "")
        }

        /** Solo el nombre, sin carpetas: "../../x" o "a/b" no deben escribir fuera de la carpeta (seguridad, V5). */
        private fun nombreSeguro(name: String): String {
            val n = File(name.replace('\\', '/')).name.replace(Regex("[\\u0000-\\u001f:*?\"<>|]"), "_").trimStart('.').take(120)
            return n.ifBlank { "archivo" }
        }

        /** Lo que pide la web tiene forma de NTRIP: servidor sin cosas raras, puerto válido y una petición GET corta (V6). */
        private fun pareceNtrip(host: String, puerto: Int, peticion: String): Boolean =
            puerto in 1..65535 && host.length in 1..253 && Regex("^[A-Za-z0-9.\\-:\\[\\]]+$").matches(host) &&
                peticion.length < 8192 && Regex("^GET /\\S* HTTP/1\\.[01]\\r\\n").containsMatchIn(peticion)

        @JavascriptInterface
        fun saveFile(name: String, base64: String, mime: String): String {
            return try {
                val bytes = Base64.decode(base64, Base64.DEFAULT)
                if (Build.VERSION.SDK_INT >= 29) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, nombreSeguro(name))
                        put(MediaStore.Downloads.MIME_TYPE, mime)
                        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/BajadaDePuntos")
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: return "No se pudo crear el archivo."
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                    "Guardado en Descargas/BajadaDePuntos/${nombreSeguro(name)}"
                } else {
                    val dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: filesDir
                    val f = File(dir, nombreSeguro(name))
                    f.writeBytes(bytes)
                    "Guardado en ${f.absolutePath}"
                }
            } catch (e: Exception) {
                "No se pudo guardar: ${e.message}"
            }
        }

        @JavascriptInterface
        fun shareFile(name: String, base64: String, mime: String) {
            try {
                val dir = File(cacheDir, "shared").apply { mkdirs() }
                val f = File(dir, nombreSeguro(name))
                f.writeBytes(Base64.decode(base64, Base64.DEFAULT))
                val uri = FileProvider.getUriForFile(this@MainActivity, "$packageName.files", f)
                val send = Intent(Intent.ACTION_SEND).apply {
                    type = mime
                    putExtra(Intent.EXTRA_STREAM, uri)
                    putExtra(Intent.EXTRA_SUBJECT, name)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                runOnUiThread { startActivity(Intent.createChooser(send, "Enviar $name")) }
            } catch (_: Exception) {
                // no se pudo preparar el archivo para compartir
            }
        }

        @JavascriptInterface
        fun copy(text: String) {
            runOnUiThread {
                val cm = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("Puntos", text))
            }
        }
    }
}
