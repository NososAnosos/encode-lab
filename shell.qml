import QtQuick
import Quickshell

ShellRoot {
    id: app
    function hide(id) { Qt.quit() }

    Loader {
        source: Qt.resolvedUrl("plugin/EncodingLab.qml")
        onLoaded: {
            item.shell = app
            item.open("{}")
        }
        onStatusChanged: if (status === Loader.Error) Qt.exit(1)
    }
}
