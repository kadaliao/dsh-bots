import Flutter
import QuickLook
import UIKit

/// Files on iOS (`dshbots/files`): `preview { path, name }` shows a file in Quick Look over the app (PDF, Office and
/// iWork documents, audio and video, …), with its own share button; false when Quick Look cannot show it, and the app
/// opens the share sheet instead. Dart: lib/ui/file_preview.dart.
final class FilesPlugin: NSObject, FlutterPlugin, QLPreviewControllerDataSource {
    private var item: PreviewItem?

    static func register(with registrar: FlutterPluginRegistrar) {
        let plugin = FilesPlugin()
        let channel = FlutterMethodChannel(name: "dshbots/files", binaryMessenger: registrar.messenger())
        registrar.addMethodCallDelegate(plugin, channel: channel)
    }

    func handle(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
        let args = call.arguments as? [String: Any] ?? [:]
        switch call.method {
        case "preview":
            guard let path = args["path"] as? String, FileManager.default.fileExists(atPath: path) else { return result(false) }
            let item = PreviewItem(url: URL(fileURLWithPath: path), title: args["name"] as? String)
            guard QLPreviewController.canPreview(item), let top = topController() else { return result(false) }
            self.item = item
            let ql = QLPreviewController()
            ql.dataSource = self
            top.present(ql, animated: true)
            result(true)
        default:
            result(FlutterMethodNotImplemented)
        }
    }

    /// The controller on top: Flutter's, or what it presents now.
    private func topController() -> UIViewController? {
        let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap { $0.windows }
        var top = (windows.first { $0.isKeyWindow } ?? windows.first)?.rootViewController
        while let presented = top?.presentedViewController { top = presented }
        return top
    }

    func numberOfPreviewItems(in controller: QLPreviewController) -> Int { item == nil ? 0 : 1 }

    func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem {
        item ?? PreviewItem(url: URL(fileURLWithPath: "/"), title: nil)
    }
}

/// A file with the name it was handed over by, which Quick Look shows as its title.
final class PreviewItem: NSObject, QLPreviewItem {
    let previewItemURL: URL?
    let previewItemTitle: String?

    init(url: URL, title: String?) {
        previewItemURL = url
        previewItemTitle = title
    }
}
