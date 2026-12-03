import Cocoa
import WebKit

/// Психея — кабинет психолога.
/// Нативное macOS-приложение: окно на WKWebView, интерфейс — в psyche.html.
/// Работает полностью офлайн, данные хранятся в WKWebView (IndexedDB).

let APP_TITLE = "Психея — кабинет психолога"

/// Принимает из интерфейса файл (base64) и сохраняет его через диалог.
/// WKWebView не умеет браузерное «скачивание», поэтому пишем сами.
final class SaveFileHandler: NSObject, WKScriptMessageHandler {
    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let filename = body["filename"] as? String,
              let b64 = body["data"] as? String,
              let data = Data(base64Encoded: b64, options: .ignoreUnknownCharacters) else {
            return
        }
        // Самопроверка: писать сразу в «Загрузки», без диалога
        if let autosave = body["autosave"] as? Bool, autosave {
            DispatchQueue.main.async {
                let dir = FileManager.default.urls(for: .downloadsDirectory,
                                                   in: .userDomainMask).first
                let url = (dir ?? FileManager.default.homeDirectoryForCurrentUser)
                    .appendingPathComponent(filename)
                do {
                    try data.write(to: url)
                    let alert = NSAlert()
                    alert.messageText = "Сохранение работает"
                    alert.informativeText = "Файл записан:\n" + url.path
                    alert.runModal()
                } catch {
                    let alert = NSAlert()
                    alert.messageText = "Сохранение не работает"
                    alert.informativeText = error.localizedDescription
                    alert.runModal()
                }
            }
            return
        }

        DispatchQueue.main.async {
            let panel = NSSavePanel()
            panel.nameFieldStringValue = filename
            panel.canCreateDirectories = true
            panel.isExtensionHidden = false
            panel.begin { response in
                guard response == .OK, let url = panel.url else { return }
                do {
                    try data.write(to: url)
                } catch {
                    let alert = NSAlert()
                    alert.messageText = "Не удалось сохранить файл"
                    alert.informativeText = error.localizedDescription
                    alert.runModal()
                }
            }
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    var window: NSWindow!
    var webView: WKWebView!
    let saveHandler = SaveFileHandler()

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()

        let config = WKWebViewConfiguration()
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")
        config.userContentController.add(saveHandler, name: "saveFile")

        // Разрешаем хранилище для локального файла
        let dataStore = WKWebsiteDataStore.default()
        config.websiteDataStore = dataStore

        let rect = NSRect(x: 0, y: 0, width: 1280, height: 880)
        webView = WKWebView(frame: rect, configuration: config)
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground")

        // Отключаем кэш, чтобы после обновления HTML всегда загружалась
        // свежая версия (иначе WKWebView показывал старый интерфейс).
        let prefs = WKWebpagePreferences()
        prefs.allowsContentJavaScript = true
        config.defaultWebpagePreferences = prefs
        URLCache.shared.removeAllCachedResponses()

        window = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = APP_TITLE
        window.minSize = NSSize(width: 900, height: 620)
        window.center()
        window.contentView = webView
        window.makeKeyAndOrderFront(nil)

        loadApp()
        NSApp.activate(ignoringOtherApps: true)
    }

    // Внешние ссылки (например, на книги) открываем в Safari,
    // а не внутри приложения.
    func webView(_ webView: WKWebView,
                 decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.allow); return
        }
        let scheme = url.scheme?.lowercased() ?? ""
        if scheme == "http" || scheme == "https" {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    // Ссылки с target="_blank"
    func webView(_ webView: WKWebView,
                 createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url,
           let scheme = url.scheme?.lowercased(),
           scheme == "http" || scheme == "https" {
            NSWorkspace.shared.open(url)
        }
        return nil
    }

    func loadApp() {
        // Ищем psyche.html рядом с исполняемым файлом и внутри бандла
        let candidates: [URL?] = [
            Bundle.main.url(forResource: "psyche", withExtension: "html"),
            Bundle.main.resourceURL?.appendingPathComponent("psyche.html"),
            Bundle.main.bundleURL.appendingPathComponent("Contents/Resources/psyche.html"),
            URL(fileURLWithPath: FileManager.default.currentDirectoryPath).appendingPathComponent("psyche.html"),
        ]

        for case let url? in candidates {
            if FileManager.default.fileExists(atPath: url.path) {
                // Читаем файл напрямую и грузим как строку — так кэш не мешает
                if let html = try? String(contentsOf: url, encoding: .utf8) {
                    webView.loadHTMLString(html, baseURL: url.deletingLastPathComponent())
                } else {
                    webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
                }
                return
            }
        }

        // Не нашли файл — показываем сообщение
        let html = """
        <html><body style="font-family:-apple-system;padding:40px;background:#faf6f0;color:#3a2e28">
        <h2>Не найден файл psyche.html</h2>
        <p>Положите psyche.html рядом с приложением и перезапустите.</p>
        </body></html>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    func buildMenu() {
        let mainMenu = NSMenu()

        // Приложение
        let appItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "О Психее", action: #selector(showAbout), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Скрыть Психею", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(withTitle: "Скрыть остальные", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Выйти", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu
        mainMenu.addItem(appItem)

        // Правка (копирование/вставка)
        let editItem = NSMenuItem()
        let editMenu = NSMenu(title: "Правка")
        editMenu.addItem(withTitle: "Отменить", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Повторить", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "Вырезать", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Копировать", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Вставить", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Выделить всё", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu
        mainMenu.addItem(editItem)

        // Вид
        let viewItem = NSMenuItem()
        let viewMenu = NSMenu(title: "Вид")
        viewMenu.addItem(withTitle: "Обновить", action: #selector(reload), keyEquivalent: "r")
        viewMenu.addItem(withTitle: "Проверить сохранение файлов", action: #selector(selfTestSave), keyEquivalent: "")
        viewMenu.addItem(withTitle: "Проверить сохранение шкал", action: #selector(selfTestScales), keyEquivalent: "")
        viewMenu.addItem(NSMenuItem.separator())
        viewMenu.addItem(withTitle: "Увеличить", action: #selector(zoomIn), keyEquivalent: "+")
        viewMenu.addItem(withTitle: "Уменьшить", action: #selector(zoomOut), keyEquivalent: "-")
        viewMenu.addItem(withTitle: "Обычный масштаб", action: #selector(zoomReset), keyEquivalent: "0")
        viewMenu.addItem(NSMenuItem.separator())
        viewMenu.addItem(withTitle: "Полный экран", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        viewItem.submenu = viewMenu
        mainMenu.addItem(viewItem)

        NSApp.mainMenu = mainMenu
    }

    @objc func showAbout() {
        let alert = NSAlert()
        alert.messageText = "Психея — кабинет психолога"
        alert.informativeText = "Версия 1.0.0\n\nЛокальное приложение для ведения практики.\nРаботает офлайн, данные хранятся на этом компьютере.\n\nПрограмма не ставит диагноз и не назначает лечение."
        alert.addButton(withTitle: "OK")
        alert.runModal()
    }

    @objc func selfTestScales() {
        webView.evaluateJavaScript("window.__selfTestScales && window.__selfTestScales()") { _, err in
            if let err = err {
                let alert = NSAlert()
                alert.messageText = "Самопроверка шкал не запустилась"
                alert.informativeText = err.localizedDescription
                alert.runModal()
            }
        }
    }

    @objc func selfTestSave() {
        webView.evaluateJavaScript("window.__selfTestSave && window.__selfTestSave()") { _, err in
            if let err = err {
                let alert = NSAlert()
                alert.messageText = "Самопроверка не запустилась"
                alert.informativeText = err.localizedDescription
                alert.runModal()
            }
        }
    }

    @objc func reload() { webView.reload() }
    @objc func zoomIn() { webView.pageZoom += 0.1 }
    @objc func zoomOut() { webView.pageZoom -= 0.1 }
    @objc func zoomReset() { webView.pageZoom = 1.0 }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.activate(ignoringOtherApps: true)
app.run()
