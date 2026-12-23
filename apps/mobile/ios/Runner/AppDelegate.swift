import Flutter
import UIKit
import Vision

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    if let registrar = engineBridge.pluginRegistry.registrar(forPlugin: "BillOcrPlugin") {
      BillOcrPlugin.register(with: registrar)
    }
  }
}

private final class BillOcrPlugin: NSObject, FlutterPlugin {
  private static let channelName = "travel_planner/bill_ocr"
  private static let maxImageBytes: Int64 = 20 * 1024 * 1024

  static func register(with registrar: FlutterPluginRegistrar) {
    let channel = FlutterMethodChannel(
      name: channelName,
      binaryMessenger: registrar.messenger()
    )
    registrar.addMethodCallDelegate(BillOcrPlugin(), channel: channel)
  }

  func handle(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
    if call.method == "deleteBillImage" {
      guard
        let arguments = call.arguments as? [String: Any],
        let path = arguments["imagePath"] as? String,
        !path.isEmpty
      else {
        result(false)
        return
      }
      let fileURL = URL(fileURLWithPath: path).standardizedFileURL.resolvingSymlinksInPath()
      let tempURL = FileManager.default.temporaryDirectory.standardizedFileURL.resolvingSymlinksInPath()
      guard fileURL.isFileURL, fileURL.path.hasPrefix(tempURL.path + "/") else {
        result(false)
        return
      }
      do {
        if FileManager.default.fileExists(atPath: fileURL.path) {
          try FileManager.default.removeItem(at: fileURL)
          result(true)
        } else {
          result(false)
        }
      } catch {
        result(false)
      }
      return
    }
    guard call.method == "recognizeBillImage" else {
      result(FlutterMethodNotImplemented)
      return
    }
    guard
      let arguments = call.arguments as? [String: Any],
      let path = arguments["imagePath"] as? String,
      !path.isEmpty
    else {
      result(FlutterError(code: "invalid_image", message: "Image is unavailable.", details: nil))
      return
    }

    let fileURL = URL(fileURLWithPath: path).standardizedFileURL.resolvingSymlinksInPath()
    let tempURL = FileManager.default.temporaryDirectory.standardizedFileURL.resolvingSymlinksInPath()
    let isInTemporaryDirectory = fileURL.path.hasPrefix(tempURL.path + "/")
    guard
      fileURL.isFileURL,
      isInTemporaryDirectory,
      let attributes = try? FileManager.default.attributesOfItem(atPath: fileURL.path),
      let size = attributes[.size] as? NSNumber,
      size.int64Value > 0,
      size.int64Value <= Self.maxImageBytes
    else {
      result(FlutterError(code: "invalid_image", message: "Image is unavailable.", details: nil))
      return
    }

    DispatchQueue.global(qos: .userInitiated).async {
      do {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        let supportedLanguages = try request.supportedRecognitionLanguages()
        let preferredLanguages = ["vi-VN", "en-US"].filter(supportedLanguages.contains)
        if !preferredLanguages.isEmpty {
          request.recognitionLanguages = preferredLanguages
        }
        try VNImageRequestHandler(url: fileURL, options: [:]).perform([request])
        let text = request.results?
          .compactMap { $0.topCandidates(1).first?.string }
          .joined(separator: "\n") ?? ""
        try? FileManager.default.removeItem(at: fileURL)
        DispatchQueue.main.async { result(text) }
      } catch {
        try? FileManager.default.removeItem(at: fileURL)
        DispatchQueue.main.async {
          result(FlutterError(code: "ocr_failed", message: "Could not recognize image text.", details: nil))
        }
      }
    }
  }
}
