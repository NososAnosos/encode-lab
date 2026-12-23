import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import "codecs.js" as Codecs

Item {
    id: root
    property var shell: null
    property var manifest: null

    // Single-mode state
    property bool chainMode: false
    property string activeCategory: "all"
    property string searchQuery: ""
    property string activeCodecId: "base64"
    property bool encodeDirection: true
    property var codecOptionsById: ({})
    property int optionsRevision: 0

    // Async AEAD worker state
    property bool aeadBusy: false
    property string aeadPendingRequest: ""
    property string aeadPendingCodecId: ""
    property string aeadPendingMode: ""

    // Pipeline / Chain state
    property var pipelineSteps: [
        { codecId: "rot13", encodeDirection: true, options: {}, enabled: true },
        { codecId: "base64", encodeDirection: true, options: { variant: "standard", padding: true }, enabled: true }
    ]
    property int selectedStepIndex: 0
    property string chainSearchQuery: ""

    // Output / Inspection metadata
    property string statusMessage: ""
    property bool statusIsError: false
    property var magicCandidates: []
    property int inputByteCount: 0
    property int outputByteCount: 0

    readonly property var activeCodec: Codecs.getCodec(activeCodecId)
    readonly property bool isAeadMode: !chainMode && activeCodec.kind === "async-bidirectional"
    readonly property var filteredCodecs: Codecs.filterCodecs(activeCategory, searchQuery, false)
    readonly property var chainFilteredCodecs: Codecs.filterCodecs("all", chainSearchQuery, true)

    function open(payload) {
        win.visible = true
        inputArea.forceActiveFocus()
        recompute()
    }

    function close() {
        win.visible = false
    }

    function closeLab() {
        close()
        if (shell && shell.hide) {
            shell.hide((manifest && manifest.id) ? manifest.id : "nosos.encoding")
        }
    }

    function generateAeadKey(codecId) {
        if (aeadBusy) return
        aeadPendingCodecId = codecId
        aeadPendingMode = "key"
        aeadPendingRequest = JSON.stringify({ mode: "key", codec: codecId }) + "\n"
        aeadBusy = true
        statusMessage = "Generating key..."
        statusIsError = false
        aeadWorker.running = true
    }

    function runAead() {
        if (aeadBusy || !isAeadMode) return
        var src = inputArea.text
        var opts = currentSingleOptions()
        aeadPendingCodecId = activeCodecId
        aeadPendingMode = encodeDirection ? "encode" : "decode"
        aeadPendingRequest = JSON.stringify({
            mode: aeadPendingMode,
            codec: activeCodecId,
            value: src,
            key: opts.key || "",
            aad: opts.aad || ""
        }) + "\n"
        aeadBusy = true
        statusMessage = encodeDirection ? "Encrypting..." : "Decrypting..."
        statusIsError = false
        aeadWorker.running = true
    }

    Process {
        id: aeadWorker
        command: ["python3", "-B", decodeURIComponent(Qt.resolvedUrl("aead.py").toString().substring(7))]
        stdinEnabled: true
        onProcessIdChanged: {
            if (processId > 0 && root.aeadPendingRequest.length > 0) {
                write(root.aeadPendingRequest)
            }
        }
        stdout: StdioCollector { id: aeadStdout }
        stderr: StdioCollector { id: aeadStderr }
        onExited: function(exitCode, exitStatus) {
            root.aeadPendingRequest = ""
            root.aeadBusy = false
            try {
                var resp = JSON.parse(aeadStdout.text)
                if (resp.error) {
                    if (root.aeadPendingMode !== "key") {
                        outputArea.text = ""
                        root.outputByteCount = 0
                    }
                    root.statusMessage = resp.error
                    root.statusIsError = true
                } else if (resp.key !== undefined) {
                    root.setOptionValue(root.aeadPendingCodecId, "key", resp.key)
                    root.statusMessage = "Generated random key for " + Codecs.getCodec(root.aeadPendingCodecId).name
                    root.statusIsError = false
                } else if (resp.value !== undefined) {
                    outputArea.text = resp.value
                    root.outputByteCount = Codecs.utf8ByteLength(resp.value)
                    root.statusMessage = root.aeadPendingMode === "encode"
                        ? "Encrypted (12-byte random nonce + tag)"
                        : "Authenticated & decrypted"
                    root.statusIsError = false
                }
            } catch (e) {
                outputArea.text = ""
                root.outputByteCount = 0
                root.statusMessage = aeadStderr.text.trim() || "Authenticated crypto worker failed."
                root.statusIsError = true
            }
        }
    }

    function getOptionValue(codecId, optKey, fallback) {
        // Bind to optionsRevision so QML re-evaluates bindings when options change
        var _rev = optionsRevision
        var map = codecOptionsById[codecId]
        if (map && map.hasOwnProperty(optKey)) return map[optKey]
        return fallback
    }

    function setOptionValue(codecId, optKey, val) {
        var next = {}
        for (var k in codecOptionsById) {
            if (codecOptionsById.hasOwnProperty(k)) next[k] = codecOptionsById[k]
        }
        var sub = {}
        if (next[codecId]) {
            for (var sk in next[codecId]) {
                if (next[codecId].hasOwnProperty(sk)) sub[sk] = next[codecId][sk]
            }
        } else {
            sub = Codecs.defaultOptionsFor(codecId)
        }
        sub[optKey] = val
        next[codecId] = sub
        codecOptionsById = next
        optionsRevision++
        recompute()
    }

    function currentSingleOptions() {
        var defaults = Codecs.defaultOptionsFor(activeCodecId)
        var saved = codecOptionsById[activeCodecId]
        if (saved) {
            for (var k in saved) {
                if (saved.hasOwnProperty(k)) defaults[k] = saved[k]
            }
        }
        return defaults
    }

    // --- Pipeline Helpers ---
    function cloneSteps(steps) {
        var out = []
        for (var i = 0; i < steps.length; i++) {
            var s = steps[i]
            var o = {}
            if (s.options) {
                for (var k in s.options) {
                    if (s.options.hasOwnProperty(k)) o[k] = s.options[k]
                }
            }
            out.push({
                codecId: s.codecId,
                encodeDirection: s.encodeDirection !== false,
                options: o,
                enabled: s.enabled !== false
            })
        }
        return out
    }

    function addPipelineStep(codecId) {
        var next = cloneSteps(pipelineSteps)
        next.push({
            codecId: codecId,
            encodeDirection: true,
            options: Codecs.defaultOptionsFor(codecId),
            enabled: true
        })
        pipelineSteps = next
        selectedStepIndex = next.length - 1
        recompute()
    }

    function removePipelineStep(idx) {
        if (idx < 0 || idx >= pipelineSteps.length) return
        var next = cloneSteps(pipelineSteps)
        next.splice(idx, 1)
        pipelineSteps = next
        if (selectedStepIndex >= next.length) selectedStepIndex = Math.max(0, next.length - 1)
        recompute()
    }

    function movePipelineStep(idx, delta) {
        var target = idx + delta
        if (target < 0 || target >= pipelineSteps.length) return
        var next = cloneSteps(pipelineSteps)
        var tmp = next[idx]
        next[idx] = next[target]
        next[target] = tmp
        pipelineSteps = next
        selectedStepIndex = target
        recompute()
    }

    function togglePipelineStepEnabled(idx) {
        if (idx < 0 || idx >= pipelineSteps.length) return
        var next = cloneSteps(pipelineSteps)
        next[idx].enabled = !next[idx].enabled
        pipelineSteps = next
        recompute()
    }

    function togglePipelineStepDirection(idx) {
        if (idx < 0 || idx >= pipelineSteps.length) return
        var next = cloneSteps(pipelineSteps)
        next[idx].encodeDirection = !next[idx].encodeDirection
        pipelineSteps = next
        recompute()
    }

    function getStepOptionValue(idx, optKey, fallback) {
        var _rev = optionsRevision
        if (idx < 0 || idx >= pipelineSteps.length) return fallback
        var opts = pipelineSteps[idx].options
        if (opts && opts.hasOwnProperty(optKey)) return opts[optKey]
        return fallback
    }

    function setStepOptionValue(idx, optKey, val) {
        if (idx < 0 || idx >= pipelineSteps.length) return
        var next = cloneSteps(pipelineSteps)
        if (!next[idx].options) next[idx].options = Codecs.defaultOptionsFor(next[idx].codecId)
        next[idx].options[optKey] = val
        pipelineSteps = next
        optionsRevision++
        recompute()
    }

    function reverseCurrentPipeline() {
        var res = Codecs.reversePipeline(pipelineSteps)
        pipelineSteps = res.steps
        selectedStepIndex = 0
        if (res.warnings.length > 0) {
            statusMessage = res.warnings.join("; ")
            statusIsError = true
        } else {
            statusMessage = "Reversed pipeline order & directions"
            statusIsError = false
        }
        recompute(true)
    }

    function jumpToMagicCandidate(candidate) {
        chainMode = false
        activeCodecId = candidate.codecId
        encodeDirection = candidate.direction
        recompute()
    }

    function recompute(preserveStatus) {
        var src = inputArea.text
        inputByteCount = Codecs.utf8ByteLength(src)
        if (!preserveStatus) {
            statusMessage = ""
            statusIsError = false
        }

        if (src.length === 0) {
            outputArea.text = ""
            outputByteCount = 0
            magicCandidates = []
            return
        }

        try {
            if (chainMode) {
                magicCandidates = []
                if (pipelineSteps.length === 0) {
                    outputArea.text = src
                    outputByteCount = inputByteCount
                    return
                }
                var res = Codecs.runPipeline(src, pipelineSteps)
                if (res.error && res.error.length > 0) {
                    outputArea.text = ""
                    outputByteCount = 0
                    statusMessage = res.error
                    statusIsError = true
                } else {
                    outputArea.text = res.output
                    outputByteCount = Codecs.utf8ByteLength(res.output)
                }
            } else if (isAeadMode) {
                magicCandidates = []
                if (!preserveStatus) {
                    statusMessage = "Press " + (encodeDirection ? "Encrypt" : "Decrypt") + " (or Ctrl+Enter) to run " + activeCodec.name
                    statusIsError = false
                }
            } else {
                if (activeCodecId === "magic") {
                    magicCandidates = Codecs.detectCandidates(src)
                } else {
                    magicCandidates = []
                }
                var out = Codecs.runCodec(activeCodecId, src, encodeDirection, currentSingleOptions())
                outputArea.text = out
                outputByteCount = Codecs.utf8ByteLength(out)
            }
        } catch (err) {
            outputArea.text = ""
            outputByteCount = 0
            statusMessage = err.message || String(err)
            statusIsError = true
        }
    }

    function copyOutput() {
        if (outputArea.text.length === 0) return
        outputArea.selectAll()
        outputArea.copy()
        outputArea.deselect()
        statusMessage = "Copied output to clipboard"
        statusIsError = false
    }

    function swapBuffers() {
        if (outputArea.text.length === 0) return
        if (!chainMode && activeCodec.kind === "one-way") return
        var prevOut = outputArea.text
        if (chainMode) {
            var rev = Codecs.reversePipeline(pipelineSteps)
            pipelineSteps = rev.steps
            selectedStepIndex = 0
            inputArea.text = prevOut
            recompute()
        } else {
            if (activeCodec.kind === "bidirectional" || activeCodec.kind === "async-bidirectional") {
                encodeDirection = !encodeDirection
            } else if (activeCodecId === "xor") {
                var curIo = getOptionValue("xor", "ioFormat", "text-to-hex")
                if (curIo === "text-to-hex") setOptionValue("xor", "ioFormat", "hex-to-text")
                else if (curIo === "hex-to-text") setOptionValue("xor", "ioFormat", "text-to-hex")
            }
            inputArea.text = prevOut
            if (isAeadMode) runAead()
            else recompute()
        }
    }

    // Reusable compact options bar component (used by both Single mode & Pipeline step editor)
    component OptionsStrip: Rectangle {
        id: optStrip
        property string targetCodecId: ""
        property bool isPipelineStep: false
        property int stepIndex: -1

        readonly property var codecObj: Codecs.getCodec(targetCodecId)
        readonly property var optionDefs: (codecObj && codecObj.options) ? codecObj.options : []

        visible: targetCodecId.length > 0 && optionDefs.length > 0
        Layout.fillWidth: true
        implicitHeight: optFlow.implicitHeight + 14
        radius: 8
        color: "#151922"
        border.color: "#242b38"
        border.width: 1

        function readOpt(opt) {
            return isPipelineStep
                ? root.getStepOptionValue(stepIndex, opt.key, opt.defaultValue)
                : root.getOptionValue(targetCodecId, opt.key, opt.defaultValue)
        }

        function writeOpt(opt, val) {
            if (isPipelineStep) root.setStepOptionValue(stepIndex, opt.key, val)
            else root.setOptionValue(targetCodecId, opt.key, val)
        }

        Flow {
            id: optFlow
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            anchors.margins: 8
            spacing: 12

            Repeater {
                model: optStrip.optionDefs
                delegate: Row {
                    id: optItem
                    property var opt: modelData
                    spacing: 6
                    height: 26

                    Text {
                        anchors.verticalCenter: parent.verticalCenter
                        textFormat: Text.PlainText
                        text: opt.label + ":"
                        color: "#8b95a5"
                        font.pixelSize: 11
                        font.weight: Font.Medium
                    }

                    // Choice option
                    Row {
                        visible: opt.type === "choice"
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 4

                        Repeater {
                            model: opt.type === "choice" ? opt.choices : []
                            delegate: Rectangle {
                                id: choiceChip
                                property bool chosen: optStrip.readOpt(optItem.opt) === modelData.value
                                height: 22
                                width: chTxt.implicitWidth + 14
                                radius: 5
                                color: choiceChip.chosen ? "#273a5e" : (chMa.containsMouse ? "#1f2532" : "#1a1f2a")
                                border.color: choiceChip.chosen ? "#3b82f6" : "#2b3240"
                                border.width: 1

                                Text {
                                    id: chTxt
                                    anchors.centerIn: parent
                                    textFormat: Text.PlainText
                                    text: modelData.label
                                    color: choiceChip.chosen ? "#93c5fd" : "#a8b2c1"
                                    font.pixelSize: 11
                                }

                                MouseArea {
                                    id: chMa
                                    anchors.fill: parent
                                    hoverEnabled: true
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: optStrip.writeOpt(optItem.opt, modelData.value)
                                }
                            }
                        }
                    }

                    // Bool toggle option
                    Rectangle {
                        id: boolChip
                        visible: opt.type === "bool"
                        anchors.verticalCenter: parent.verticalCenter
                        property bool isChecked: !!optStrip.readOpt(optItem.opt)
                        height: 22
                        width: bTxt.implicitWidth + 16
                        radius: 5
                        color: boolChip.isChecked ? "#1e3a5f" : "#1a1f2a"
                        border.color: boolChip.isChecked ? "#3b82f6" : "#2b3240"
                        border.width: 1

                        Text {
                            id: bTxt
                            anchors.centerIn: parent
                            textFormat: Text.PlainText
                            text: boolChip.isChecked ? "On" : "Off"
                            color: boolChip.isChecked ? "#93c5fd" : "#8b95a5"
                            font.pixelSize: 11
                            font.weight: boolChip.isChecked ? Font.Medium : Font.Normal
                        }

                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: optStrip.writeOpt(optItem.opt, !boolChip.isChecked)
                        }
                    }

                    // Integer stepper option (e.g., Caesar shift)
                    Row {
                        visible: opt.type === "int"
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 4

                        Rectangle {
                            width: 22; height: 22; radius: 5
                            color: decMa.containsMouse ? "#252c3b" : "#1a1f2a"
                            border.color: "#2b3240"; border.width: 1
                            Text { anchors.centerIn: parent; textFormat: Text.PlainText; text: "-"; color: "#d4dbe5"; font.pixelSize: 12 }
                            MouseArea {
                                id: decMa; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    var cur = parseInt(optStrip.readOpt(optItem.opt), 10)
                                    if (isNaN(cur)) cur = optItem.opt.defaultValue
                                    var minV = optItem.opt.min !== undefined ? optItem.opt.min : 0
                                    if (cur > minV) optStrip.writeOpt(optItem.opt, cur - 1)
                                }
                            }
                        }

                        Rectangle {
                            width: 34; height: 22; radius: 5
                            color: "#11141c"; border.color: "#2b3240"; border.width: 1
                            Text {
                                anchors.centerIn: parent
                                textFormat: Text.PlainText
                                text: String(optStrip.readOpt(optItem.opt))
                                color: "#e6ebf2"
                                font.family: "monospace"
                                font.pixelSize: 11
                            }
                        }

                        Rectangle {
                            width: 22; height: 22; radius: 5
                            color: incMa.containsMouse ? "#252c3b" : "#1a1f2a"
                            border.color: "#2b3240"; border.width: 1
                            Text { anchors.centerIn: parent; textFormat: Text.PlainText; text: "+"; color: "#d4dbe5"; font.pixelSize: 12 }
                            MouseArea {
                                id: incMa; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    var cur = parseInt(optStrip.readOpt(optItem.opt), 10)
                                    if (isNaN(cur)) cur = optItem.opt.defaultValue
                                    var maxV = optItem.opt.max !== undefined ? optItem.opt.max : 99
                                    if (cur < maxV) optStrip.writeOpt(optItem.opt, cur + 1)
                                }
                            }
                        }
                    }

                    // Text option (e.g., XOR / Vigenere / Substitution / AAD)
                    Rectangle {
                        visible: opt.type === "text"
                        anchors.verticalCenter: parent.verticalCenter
                        width: opt.key === "alphabet" ? 230 : 150
                        height: 24; radius: 5
                        color: "#11141c"
                        border.color: keyInput.activeFocus ? "#3b82f6" : "#2b3240"
                        border.width: 1

                        TextInput {
                            id: keyInput
                            anchors.fill: parent
                            anchors.leftMargin: 7
                            anchors.rightMargin: 7
                            verticalAlignment: TextInput.AlignVCenter
                            clip: true
                            color: "#e6ebf2"
                            selectionColor: "#2563eb"
                            selectedTextColor: "#ffffff"
                            font.family: "monospace"
                            font.pixelSize: 11
                            text: String(optStrip.readOpt(optItem.opt))
                            onTextEdited: optStrip.writeOpt(optItem.opt, text)
                        }
                    }

                    // AEAD Hex Key + Generate Key button
                    Row {
                        visible: opt.type === "aead-key"
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 6

                        Rectangle {
                            width: 260; height: 24; radius: 5
                            color: "#11141c"
                            border.color: aeadKeyInput.activeFocus ? "#3b82f6" : "#2b3240"
                            border.width: 1

                            TextInput {
                                id: aeadKeyInput
                                anchors.fill: parent
                                anchors.leftMargin: 7
                                anchors.rightMargin: 7
                                verticalAlignment: TextInput.AlignVCenter
                                clip: true
                                color: "#e6ebf2"
                                selectionColor: "#2563eb"
                                selectedTextColor: "#ffffff"
                                font.family: "monospace"
                                font.pixelSize: 11
                                text: String(optStrip.readOpt(optItem.opt))
                                onTextEdited: optStrip.writeOpt(optItem.opt, text)

                                Text {
                                    anchors.verticalCenter: parent.verticalCenter
                                    visible: aeadKeyInput.text.length === 0
                                    textFormat: Text.PlainText
                                    text: optItem.opt.placeholder || "Hex key..."
                                    color: "#525b6a"
                                    font.pixelSize: 10
                                }
                            }
                        }

                        Rectangle {
                            height: 24
                            width: genKeyTxt.implicitWidth + 14
                            radius: 5
                            color: genKeyMa.containsMouse ? "#28416d" : "#1c2a42"
                            border.color: "#3b82f6"
                            border.width: 1

                            Text {
                                id: genKeyTxt
                                anchors.centerIn: parent
                                textFormat: Text.PlainText
                                text: root.aeadBusy ? "..." : "Generate Key"
                                color: "#bfdbfe"
                                font.pixelSize: 11
                                font.weight: Font.Medium
                            }

                            MouseArea {
                                id: genKeyMa
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: root.generateAeadKey(optStrip.targetCodecId)
                            }
                        }
                    }
                }
            }
        }
    }

    FloatingWindow {
        id: win
        title: "Encode Lab"
        implicitWidth: 980
        implicitHeight: 680
        minimumSize: Qt.size(720, 480)
        color: "#111318"
        visible: false

        onClosed: root.closeLab()

        Shortcut {
            sequence: "Escape"
            onActivated: root.closeLab()
        }
        Shortcut {
            sequence: "Ctrl+L"
            onActivated: {
                inputArea.text = ""
                root.recompute()
                inputArea.forceActiveFocus()
            }
        }
        Shortcut {
            sequence: "Ctrl+Shift+C"
            onActivated: root.copyOutput()
        }
        Shortcut {
            sequence: "Ctrl+Shift+S"
            onActivated: root.swapBuffers()
        }
        Shortcut {
            sequence: "Ctrl+P"
            onActivated: {
                root.chainMode = !root.chainMode
                root.recompute()
            }
        }
        Shortcut {
            sequence: "Ctrl+Return"
            onActivated: if (root.isAeadMode) root.runAead()
        }
        Shortcut {
            sequence: "Ctrl+Enter"
            onActivated: if (root.isAeadMode) root.runAead()
        }
        Shortcut {
            sequence: "Ctrl+K"
            onActivated: {
                if (root.chainMode) {
                    chainSearchInput.forceActiveFocus()
                    chainSearchInput.selectAll()
                } else {
                    searchInput.forceActiveFocus()
                    searchInput.selectAll()
                }
            }
        }

        ColumnLayout {
            anchors.fill: parent
            anchors.margins: 16
            spacing: 11

            // ================================================================
            // Header Bar
            // ================================================================
            RowLayout {
                Layout.fillWidth: true
                spacing: 10

                Text {
                    textFormat: Text.PlainText
                    text: "Encode Lab"
                    color: "#f2f4f8"
                    font.pixelSize: 18
                    font.weight: Font.DemiBold
                }

                // Single vs Chain workspace switch
                Rectangle {
                    height: 30
                    width: wsRow.implicitWidth + 8
                    radius: 8
                    color: "#1b1f27"
                    border.color: "#2b313d"
                    border.width: 1

                    Row {
                        id: wsRow
                        anchors.centerIn: parent
                        spacing: 4

                        Repeater {
                            model: ["Single", "Chain"]
                            delegate: Rectangle {
                                property bool selected: (index === 1) === root.chainMode
                                height: 22
                                width: wsLbl.implicitWidth + 16
                                radius: 6
                                color: selected ? "#273a5e" : "transparent"
                                border.color: selected ? "#3b82f6" : "transparent"
                                border.width: 1

                                Text {
                                    id: wsLbl
                                    anchors.centerIn: parent
                                    textFormat: Text.PlainText
                                    text: index === 1 ? ("Chain (" + root.pipelineSteps.length + ")") : modelData
                                    color: selected ? "#93c5fd" : "#9aa4b2"
                                    font.pixelSize: 12
                                    font.weight: Font.Medium
                                }

                                MouseArea {
                                    anchors.fill: parent
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: {
                                        root.chainMode = (index === 1)
                                        root.recompute()
                                    }
                                }
                            }
                        }
                    }
                }

                Item { Layout.fillWidth: true }

                // Direction toggle (Single mode, bidirectional & async-bidirectional codecs)
                Rectangle {
                    visible: !root.chainMode && (root.activeCodec.kind === "bidirectional" || root.activeCodec.kind === "async-bidirectional")
                    height: 30
                    width: dirRow.implicitWidth + 8
                    radius: 8
                    color: "#1b1f27"
                    border.color: "#2b313d"
                    border.width: 1

                    Row {
                        id: dirRow
                        anchors.centerIn: parent
                        spacing: 4

                        Repeater {
                            model: [
                                root.activeCodec.encodeLabel || "Encode",
                                root.activeCodec.decodeLabel || "Decode"
                            ]
                            delegate: Rectangle {
                                height: 22
                                width: dirLabel.implicitWidth + 18
                                radius: 6
                                property bool selected: (index === 0) === root.encodeDirection
                                color: selected ? "#3b82f6" : "transparent"

                                Text {
                                    id: dirLabel
                                    anchors.centerIn: parent
                                    textFormat: Text.PlainText
                                    text: modelData
                                    color: selected ? "#ffffff" : "#9aa4b2"
                                    font.pixelSize: 12
                                    font.weight: Font.Medium
                                }

                                MouseArea {
                                    anchors.fill: parent
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: {
                                        root.encodeDirection = (index === 0)
                                        root.recompute()
                                    }
                                }
                            }
                        }
                    }
                }

                // Explicit Run button for AEAD authenticated ciphers
                Rectangle {
                    visible: root.isAeadMode
                    height: 30
                    width: runAeadTxt.implicitWidth + 20
                    radius: 8
                    color: runAeadMa.containsMouse ? "#15803d" : "#16a34a"

                    Text {
                        id: runAeadTxt
                        anchors.centerIn: parent
                        textFormat: Text.PlainText
                        text: root.aeadBusy ? "Working..." : (root.encodeDirection ? "Encrypt ↵" : "Decrypt ↵")
                        color: "#ffffff"
                        font.pixelSize: 12
                        font.weight: Font.Medium
                    }
                    MouseArea {
                        id: runAeadMa
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: root.runAead()
                    }
                }

                // Kind badge for self-inverse / one-way modes
                Rectangle {
                    visible: !root.chainMode && root.activeCodec.kind !== "bidirectional" && root.activeCodec.kind !== "async-bidirectional"
                    height: 30
                    width: kindTxt.implicitWidth + 18
                    radius: 8
                    color: "#171c26"
                    border.color: "#2b3242"
                    border.width: 1

                    Text {
                        id: kindTxt
                        anchors.centerIn: parent
                        textFormat: Text.PlainText
                        text: root.activeCodec.kind === "self-inverse"
                            ? "Self-Inverse"
                            : (root.activeCodec.encodeLabel || "One-Way")
                        color: "#8b95a5"
                        font.pixelSize: 11
                        font.weight: Font.Medium
                    }
                }

                // Swap button
                Rectangle {
                    visible: root.chainMode || root.activeCodec.kind !== "one-way"
                    height: 30
                    width: swapTxt.implicitWidth + 20
                    radius: 8
                    color: swapMa.containsMouse ? "#252b36" : "#1b1f27"
                    border.color: "#2b313d"
                    border.width: 1

                    Text {
                        id: swapTxt
                        anchors.centerIn: parent
                        textFormat: Text.PlainText
                        text: "Swap ⇄"
                        color: "#d4dbe5"
                        font.pixelSize: 12
                    }
                    MouseArea {
                        id: swapMa
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: root.swapBuffers()
                    }
                }

                // Clear button
                Rectangle {
                    height: 30
                    width: clearTxt.implicitWidth + 20
                    radius: 8
                    color: clearMa.containsMouse ? "#252b36" : "#1b1f27"
                    border.color: "#2b313d"
                    border.width: 1

                    Text {
                        id: clearTxt
                        anchors.centerIn: parent
                        textFormat: Text.PlainText
                        text: "Clear"
                        color: "#d4dbe5"
                        font.pixelSize: 12
                    }
                    MouseArea {
                        id: clearMa
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            inputArea.text = ""
                            root.recompute()
                            inputArea.forceActiveFocus()
                        }
                    }
                }

                // Copy Output button
                Rectangle {
                    height: 30
                    width: copyTxt.implicitWidth + 20
                    radius: 8
                    color: copyMa.containsMouse ? "#2563eb" : "#3b82f6"

                    Text {
                        id: copyTxt
                        anchors.centerIn: parent
                        textFormat: Text.PlainText
                        text: "Copy Output"
                        color: "#ffffff"
                        font.pixelSize: 12
                        font.weight: Font.Medium
                    }
                    MouseArea {
                        id: copyMa
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: root.copyOutput()
                    }
                }
            }

            // ================================================================
            // Single Mode: Category Tabs + Search + Wrapping Codec Grid
            // ================================================================
            ColumnLayout {
                visible: !root.chainMode
                Layout.fillWidth: true
                spacing: 8

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 6

                    Repeater {
                        model: Codecs.CATEGORIES
                        delegate: Rectangle {
                            property bool active: root.activeCategory === modelData.id && root.searchQuery.length === 0
                            height: 26
                            width: catTxt.implicitWidth + 18
                            radius: 6
                            color: active ? "#222b3d" : (catMa.containsMouse ? "#1a1f2a" : "transparent")
                            border.color: active ? "#3b82f6" : "#232936"
                            border.width: 1

                            Text {
                                id: catTxt
                                anchors.centerIn: parent
                                textFormat: Text.PlainText
                                text: modelData.label
                                color: active ? "#93c5fd" : "#8b95a5"
                                font.pixelSize: 11
                                font.weight: active ? Font.DemiBold : Font.Normal
                            }

                            MouseArea {
                                id: catMa
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    root.searchQuery = ""
                                    searchInput.text = ""
                                    root.activeCategory = modelData.id
                                }
                            }
                        }
                    }

                    Item { Layout.fillWidth: true }

                    // Search box
                    Rectangle {
                        width: 210
                        height: 26
                        radius: 6
                        color: "#161920"
                        border.color: searchInput.activeFocus ? "#3b82f6" : "#262b36"
                        border.width: 1

                        TextInput {
                            id: searchInput
                            anchors.fill: parent
                            anchors.leftMargin: 8
                            anchors.rightMargin: 24
                            verticalAlignment: TextInput.AlignVCenter
                            clip: true
                            color: "#e6ebf2"
                            selectionColor: "#2563eb"
                            selectedTextColor: "#ffffff"
                            font.pixelSize: 12
                            onTextChanged: root.searchQuery = text
                            Keys.onReturnPressed: {
                                if (root.filteredCodecs.length > 0) {
                                    root.activeCodecId = root.filteredCodecs[0].id
                                    root.recompute()
                                    inputArea.forceActiveFocus()
                                }
                            }
                            Keys.onEscapePressed: {
                                if (text.length > 0) {
                                    text = ""
                                    root.searchQuery = ""
                                } else {
                                    inputArea.forceActiveFocus()
                                }
                            }

                            Text {
                                anchors.verticalCenter: parent.verticalCenter
                                visible: searchInput.text.length === 0
                                textFormat: Text.PlainText
                                text: "Filter codecs... (Ctrl+K)"
                                color: "#525b6a"
                                font.pixelSize: 11
                            }
                        }

                        Text {
                            visible: searchInput.text.length > 0
                            anchors.right: parent.right
                            anchors.rightMargin: 7
                            anchors.verticalCenter: parent.verticalCenter
                            textFormat: Text.PlainText
                            text: "×"
                            color: "#8b95a5"
                            font.pixelSize: 14

                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    searchInput.text = ""
                                    root.searchQuery = ""
                                }
                            }
                        }
                    }
                }

                // Wrapping codec pills
                Flow {
                    Layout.fillWidth: true
                    spacing: 6

                    Repeater {
                        model: root.filteredCodecs
                        delegate: Rectangle {
                            property bool active: root.activeCodecId === modelData.id
                            height: 27
                            width: modeTxt.implicitWidth + 18
                            radius: 7
                            color: active ? "#273043" : (modeMa.containsMouse ? "#1c2029" : "#161920")
                            border.color: active ? "#3b82f6" : "#252a35"
                            border.width: 1

                            Text {
                                id: modeTxt
                                anchors.centerIn: parent
                                textFormat: Text.PlainText
                                text: modelData.name
                                color: active ? "#93c5fd" : "#a8b2c1"
                                font.pixelSize: 12
                                font.weight: active ? Font.DemiBold : Font.Normal
                            }

                            MouseArea {
                                id: modeMa
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    root.activeCodecId = modelData.id
                                    root.recompute()
                                }
                            }
                        }
                    }

                    Text {
                        visible: root.filteredCodecs.length === 0
                        textFormat: Text.PlainText
                        text: "No matching codecs."
                        color: "#6b7280"
                        font.pixelSize: 12
                    }
                }

                // Contextual options for active codec
                OptionsStrip {
                    targetCodecId: root.activeCodecId
                    isPipelineStep: false
                }

                // Auto-Detect ("Magic") quick-jump badges
                Rectangle {
                    visible: root.activeCodecId === "magic" && root.magicCandidates.length > 0
                    Layout.fillWidth: true
                    implicitHeight: magicFlow.implicitHeight + 12
                    radius: 8
                    color: "#151c26"
                    border.color: "#25344d"
                    border.width: 1

                    Flow {
                        id: magicFlow
                        anchors.left: parent.left
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        anchors.margins: 6
                        spacing: 6

                        Text {
                            height: 22
                            verticalAlignment: Text.AlignVCenter
                            textFormat: Text.PlainText
                            text: "Jump to:"
                            color: "#7c8594"
                            font.pixelSize: 11
                            font.weight: Font.Medium
                        }

                        Repeater {
                            model: root.magicCandidates.slice(0, 6)
                            delegate: Rectangle {
                                height: 22
                                width: mTxt.implicitWidth + 16
                                radius: 5
                                color: mMa.containsMouse ? "#28416d" : "#1c2a42"
                                border.color: "#3b82f6"
                                border.width: 1

                                Text {
                                    id: mTxt
                                    anchors.centerIn: parent
                                    textFormat: Text.PlainText
                                    text: modelData.name + " " + modelData.confidence + "%"
                                    color: "#bfdbfe"
                                    font.pixelSize: 11
                                }

                                MouseArea {
                                    id: mMa
                                    anchors.fill: parent
                                    hoverEnabled: true
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: root.jumpToMagicCandidate(modelData)
                                }
                            }
                        }
                    }
                }
            }

            // ================================================================
            // Chain / Pipeline Mode Builder
            // ================================================================
            ColumnLayout {
                visible: root.chainMode
                Layout.fillWidth: true
                spacing: 8

                // Add-step bar + pipeline actions
                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8

                    Text {
                        textFormat: Text.PlainText
                        text: "PIPELINE"
                        color: "#7c8594"
                        font.pixelSize: 11
                        font.weight: Font.DemiBold
                        font.letterSpacing: 1
                    }

                    Rectangle {
                        width: 220
                        height: 26
                        radius: 6
                        color: "#161920"
                        border.color: chainSearchInput.activeFocus ? "#3b82f6" : "#262b36"
                        border.width: 1

                        TextInput {
                            id: chainSearchInput
                            anchors.fill: parent
                            anchors.leftMargin: 8
                            anchors.rightMargin: 8
                            verticalAlignment: TextInput.AlignVCenter
                            clip: true
                            color: "#e6ebf2"
                            font.pixelSize: 12
                            onTextChanged: root.chainSearchQuery = text
                            Keys.onReturnPressed: {
                                if (root.chainFilteredCodecs.length > 0) {
                                    root.addPipelineStep(root.chainFilteredCodecs[0].id)
                                    text = ""
                                    root.chainSearchQuery = ""
                                }
                            }

                            Text {
                                anchors.verticalCenter: parent.verticalCenter
                                visible: chainSearchInput.text.length === 0
                                textFormat: Text.PlainText
                                text: "Add step... (Enter to append)"
                                color: "#525b6a"
                                font.pixelSize: 11
                            }
                        }
                    }

                    Item { Layout.fillWidth: true }

                    Rectangle {
                        height: 26
                        width: revTxt.implicitWidth + 16
                        radius: 6
                        color: revMa.containsMouse ? "#252b36" : "#1b1f27"
                        border.color: "#2b313d"
                        border.width: 1

                        Text {
                            id: revTxt
                            anchors.centerIn: parent
                            textFormat: Text.PlainText
                            text: "Reverse Chain ⇄"
                            color: "#d4dbe5"
                            font.pixelSize: 11
                        }
                        MouseArea {
                            id: revMa
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: root.reverseCurrentPipeline()
                        }
                    }

                    Rectangle {
                        height: 26
                        width: clrChainTxt.implicitWidth + 16
                        radius: 6
                        color: clrChainMa.containsMouse ? "#2e2024" : "#1b1f27"
                        border.color: "#2b313d"
                        border.width: 1

                        Text {
                            id: clrChainTxt
                            anchors.centerIn: parent
                            textFormat: Text.PlainText
                            text: "Clear Steps"
                            color: "#d4dbe5"
                            font.pixelSize: 11
                        }
                        MouseArea {
                            id: clrChainMa
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: {
                                root.pipelineSteps = []
                                root.selectedStepIndex = 0
                                root.recompute()
                            }
                        }
                    }
                }

                // Quick-add codec chips (filtered by chainSearchQuery)
                Flow {
                    Layout.fillWidth: true
                    spacing: 5

                    Repeater {
                        model: root.chainFilteredCodecs.slice(0, root.chainSearchQuery.length > 0 ? 16 : 12)
                        delegate: Rectangle {
                            height: 23
                            width: addChipTxt.implicitWidth + 14
                            radius: 5
                            color: addChipMa.containsMouse ? "#24324c" : "#161a23"
                            border.color: addChipMa.containsMouse ? "#3b82f6" : "#252b38"
                            border.width: 1

                            Text {
                                id: addChipTxt
                                anchors.centerIn: parent
                                textFormat: Text.PlainText
                                text: "+ " + modelData.name
                                color: "#9aa4b2"
                                font.pixelSize: 11
                            }

                            MouseArea {
                                id: addChipMa
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: root.addPipelineStep(modelData.id)
                            }
                        }
                    }
                }

                // Active steps strip
                Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: Math.min(130, Math.max(38, stepCol.implicitHeight + 12))
                    radius: 8
                    color: "#141820"
                    border.color: "#242a36"
                    border.width: 1

                    ScrollView {
                        anchors.fill: parent
                        anchors.margins: 6
                        clip: true

                        Column {
                            id: stepCol
                            width: parent.width
                            spacing: 5

                            Text {
                                visible: root.pipelineSteps.length === 0
                                textFormat: Text.PlainText
                                text: "No steps in pipeline — click '+ Codec' above to add transforms."
                                color: "#6b7280"
                                font.pixelSize: 12
                            }

                            Repeater {
                                model: root.pipelineSteps
                                delegate: Rectangle {
                                    property var stepCodec: Codecs.getCodec(modelData.codecId)
                                    property bool selected: index === root.selectedStepIndex
                                    width: stepCol.width
                                    height: 30
                                    radius: 6
                                    color: selected ? "#1e2738" : "#181c25"
                                    border.color: selected ? "#3b82f6" : "#252c3a"
                                    border.width: 1
                                    opacity: modelData.enabled !== false ? 1.0 : 0.48

                                    MouseArea {
                                        anchors.fill: parent
                                        onClicked: root.selectedStepIndex = index
                                    }

                                    RowLayout {
                                        anchors.fill: parent
                                        anchors.leftMargin: 8
                                        anchors.rightMargin: 6
                                        spacing: 8

                                        Text {
                                            textFormat: Text.PlainText
                                            text: (index + 1) + "."
                                            color: "#6b7280"
                                            font.family: "monospace"
                                            font.pixelSize: 11
                                        }

                                        Text {
                                            textFormat: Text.PlainText
                                            text: stepCodec.name
                                            color: "#e6ebf2"
                                            font.pixelSize: 12
                                            font.weight: Font.Medium
                                        }

                                        // Step direction toggle
                                        Rectangle {
                                            visible: stepCodec.kind === "bidirectional"
                                            height: 20
                                            width: sDirTxt.implicitWidth + 14
                                            radius: 4
                                            color: modelData.encodeDirection ? "#1e3a5f" : "#3b2745"
                                            border.color: modelData.encodeDirection ? "#3b82f6" : "#a855f7"
                                            border.width: 1

                                            Text {
                                                id: sDirTxt
                                                anchors.centerIn: parent
                                                textFormat: Text.PlainText
                                                text: modelData.encodeDirection
                                                    ? (stepCodec.encodeLabel || "Encode")
                                                    : (stepCodec.decodeLabel || "Decode")
                                                color: modelData.encodeDirection ? "#bfdbfe" : "#e9d5ff"
                                                font.pixelSize: 10
                                                font.weight: Font.Medium
                                            }
                                            MouseArea {
                                                anchors.fill: parent
                                                cursorShape: Qt.PointingHandCursor
                                                onClicked: root.togglePipelineStepDirection(index)
                                            }
                                        }

                                        Text {
                                            visible: stepCodec.kind !== "bidirectional"
                                            textFormat: Text.PlainText
                                            text: stepCodec.kind === "self-inverse" ? "transform" : "one-way"
                                            color: "#6b7280"
                                            font.pixelSize: 10
                                        }

                                        Item { Layout.fillWidth: true }

                                        // Enable / Disable
                                        Rectangle {
                                            width: 44; height: 20; radius: 4
                                            color: "#151922"; border.color: "#2a3140"; border.width: 1
                                            Text {
                                                anchors.centerIn: parent
                                                textFormat: Text.PlainText
                                                text: modelData.enabled !== false ? "On" : "Off"
                                                color: modelData.enabled !== false ? "#86efac" : "#9aa4b2"
                                                font.pixelSize: 10
                                            }
                                            MouseArea {
                                                anchors.fill: parent
                                                cursorShape: Qt.PointingHandCursor
                                                onClicked: root.togglePipelineStepEnabled(index)
                                            }
                                        }

                                        // Move Up
                                        Rectangle {
                                            width: 22; height: 20; radius: 4
                                            color: "#151922"; border.color: "#2a3140"; border.width: 1
                                            Text { anchors.centerIn: parent; textFormat: Text.PlainText; text: "↑"; color: "#a8b2c1"; font.pixelSize: 11 }
                                            MouseArea {
                                                anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                                                onClicked: root.movePipelineStep(index, -1)
                                            }
                                        }

                                        // Move Down
                                        Rectangle {
                                            width: 22; height: 20; radius: 4
                                            color: "#151922"; border.color: "#2a3140"; border.width: 1
                                            Text { anchors.centerIn: parent; textFormat: Text.PlainText; text: "↓"; color: "#a8b2c1"; font.pixelSize: 11 }
                                            MouseArea {
                                                anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                                                onClicked: root.movePipelineStep(index, 1)
                                            }
                                        }

                                        // Remove
                                        Rectangle {
                                            width: 22; height: 20; radius: 4
                                            color: "#24181c"; border.color: "#4b2630"; border.width: 1
                                            Text { anchors.centerIn: parent; textFormat: Text.PlainText; text: "×"; color: "#f87171"; font.pixelSize: 12 }
                                            MouseArea {
                                                anchors.fill: parent; cursorShape: Qt.PointingHandCursor
                                                onClicked: root.removePipelineStep(index)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // Selected pipeline step options bar
                OptionsStrip {
                    targetCodecId: (root.pipelineSteps.length > 0 && root.selectedStepIndex >= 0 && root.selectedStepIndex < root.pipelineSteps.length)
                        ? root.pipelineSteps[root.selectedStepIndex].codecId
                        : ""
                    isPipelineStep: true
                    stepIndex: root.selectedStepIndex
                }
            }

            // ================================================================
            // Input / Output Split Panes
            // ================================================================
            RowLayout {
                Layout.fillWidth: true
                Layout.fillHeight: true
                spacing: 12

                // Input pane
                ColumnLayout {
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    spacing: 6

                    Text {
                        textFormat: Text.PlainText
                        text: "INPUT"
                        color: "#7c8594"
                        font.pixelSize: 11
                        font.weight: Font.DemiBold
                        font.letterSpacing: 1
                    }

                    Rectangle {
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        radius: 10
                        color: "#161920"
                        border.color: inputArea.activeFocus ? "#3b82f6" : "#262b36"
                        border.width: 1

                        ScrollView {
                            anchors.fill: parent
                            anchors.margins: 10
                            clip: true

                            TextArea {
                                id: inputArea
                                placeholderText: "Paste or type text here..."
                                placeholderTextColor: "#525b6a"
                                color: "#e6ebf2"
                                selectionColor: "#2563eb"
                                selectedTextColor: "#ffffff"
                                font.family: "monospace"
                                font.pixelSize: 13
                                wrapMode: TextEdit.Wrap
                                background: null
                                onTextChanged: root.recompute()
                            }
                        }
                    }
                }

                // Output pane
                ColumnLayout {
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    spacing: 6

                    RowLayout {
                        Layout.fillWidth: true

                        Text {
                            textFormat: Text.PlainText
                            text: "OUTPUT"
                            color: "#7c8594"
                            font.pixelSize: 11
                            font.weight: Font.DemiBold
                            font.letterSpacing: 1
                        }

                        Item { Layout.fillWidth: true }

                        Text {
                            textFormat: Text.PlainText
                            text: root.chainMode
                                ? ("CHAIN · " + root.pipelineSteps.length + " STEP" + (root.pipelineSteps.length === 1 ? "" : "S"))
                                : (root.activeCodec.name.toUpperCase() + ((root.activeCodec.kind === "bidirectional" || root.activeCodec.kind === "async-bidirectional")
                                    ? (" · " + (root.encodeDirection ? (root.activeCodec.encodeLabel || "ENCODE") : (root.activeCodec.decodeLabel || "DECODE")).toUpperCase())
                                    : ""))
                            color: "#5c687a"
                            font.pixelSize: 10
                            font.weight: Font.DemiBold
                            font.letterSpacing: 0.8
                        }
                    }

                    Rectangle {
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        radius: 10
                        color: "#161920"
                        border.color: "#262b36"
                        border.width: 1

                        ScrollView {
                            anchors.fill: parent
                            anchors.margins: 10
                            clip: true

                            TextArea {
                                id: outputArea
                                readOnly: true
                                placeholderText: "Result appears here..."
                                placeholderTextColor: "#525b6a"
                                color: "#c9f2c7"
                                selectionColor: "#2563eb"
                                selectedTextColor: "#ffffff"
                                font.family: "monospace"
                                font.pixelSize: 13
                                wrapMode: TextEdit.Wrap
                                background: null
                            }
                        }
                    }
                }
            }

            // ================================================================
            // Footer Status Bar
            // ================================================================
            RowLayout {
                Layout.fillWidth: true
                spacing: 12

                Text {
                    textFormat: Text.PlainText
                    text: root.statusMessage.length > 0
                        ? root.statusMessage
                        : "Esc close · Ctrl+K filter · Ctrl+P chain · Ctrl+L clear · Ctrl+Shift+C copy"
                    color: root.statusIsError ? "#f87171" : "#6b7280"
                    font.pixelSize: 12
                }

                Item { Layout.fillWidth: true }

                Text {
                    textFormat: Text.PlainText
                    text: "In: " + inputArea.text.length + " chars (" + root.inputByteCount + " B)  |  Out: " + outputArea.text.length + " chars (" + root.outputByteCount + " B)"
                    color: "#6b7280"
                    font.pixelSize: 12
                    font.family: "monospace"
                }
            }
        }
    }
}
