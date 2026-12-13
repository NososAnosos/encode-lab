import QtQuick
import Quickshell

ShellRoot {
    id: app
    function hide(id) { Qt.quit() }

    Loader {
        source: Qt.url("file://" + Quickshell.env("HOME") + "/.config/omarchy/plugins/nosos.encoding/EncodingLab.qml")
        onLoaded: {
            item.shell = app
            item.open("{}")
        }
        onStatusChanged: if (status === Loader.Error) Qt.exit(1)
    }
}
