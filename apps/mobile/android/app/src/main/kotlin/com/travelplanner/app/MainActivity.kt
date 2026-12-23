package com.travelplanner.app

import android.net.Uri
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions

class MainActivity : FlutterActivity() {
    private val ocrChannel = "travel_planner/bill_ocr"
    private val maxImageBytes = 20L * 1024 * 1024

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, ocrChannel)
            .setMethodCallHandler { call, result ->
                if (call.method == "deleteBillImage") {
                    val path = call.argument<String>("imagePath")
                    val file = try {
                        if (path.isNullOrBlank()) null else File(path).canonicalFile
                    } catch (_: Exception) {
                        null
                    }
                    val allowedRoots = listOfNotNull(cacheDir, externalCacheDir)
                        .mapNotNull { root -> try { root.canonicalFile } catch (_: Exception) { null } }
                    val isInAppCache = file != null && allowedRoots.any { root ->
                        file.path.startsWith(root.path + File.separator)
                    }
                    result.success(isInAppCache && file!!.isFile && file.delete())
                    return@setMethodCallHandler
                }
                if (call.method != "recognizeBillImage") {
                    result.notImplemented()
                    return@setMethodCallHandler
                }

                val path = call.argument<String>("imagePath")
                if (path.isNullOrBlank()) {
                    result.error("invalid_image", "Image is unavailable.", null)
                    return@setMethodCallHandler
                }

                val file = try {
                    File(path).canonicalFile
                } catch (_: Exception) {
                    result.error("invalid_image", "Image is unavailable.", null)
                    return@setMethodCallHandler
                }
                val allowedRoots = listOfNotNull(cacheDir, externalCacheDir)
                    .mapNotNull { root -> try { root.canonicalFile } catch (_: Exception) { null } }
                val isInAppCache = allowedRoots.any { root ->
                    file.path.startsWith(root.path + File.separator)
                }
                if (!isInAppCache || !file.isFile || file.length() <= 0L || file.length() > maxImageBytes) {
                    result.error("invalid_image", "Image is unavailable.", null)
                    return@setMethodCallHandler
                }

                val recognizer = try {
                    TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
                } catch (_: Exception) {
                    file.delete()
                    result.error("ocr_unavailable", "On-device text recognition is unavailable.", null)
                    return@setMethodCallHandler
                }
                try {
                    val image = InputImage.fromFilePath(applicationContext, Uri.fromFile(file))
                    recognizer.process(image).addOnCompleteListener { task ->
                        recognizer.close()
                        file.delete()
                        if (task.isSuccessful) {
                            result.success(task.result?.text.orEmpty())
                        } else {
                            result.error("ocr_failed", "Could not recognize image text.", null)
                        }
                    }
                } catch (_: Exception) {
                    recognizer.close()
                    file.delete()
                    result.error("ocr_failed", "Could not recognize image text.", null)
                }
            }
    }
}
