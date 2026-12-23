"use strict"

const fs = require("fs")
const path = require("path")
const vm = require("vm")
const assert = require("assert")
const crypto = require("crypto")
const { execFileSync } = require("child_process")

// Load plugin/codecs.js directly, stripping QML's ".pragma library" header
const codecPath = path.resolve(__dirname, "..", "plugin", "codecs.js")
const rawSource = fs.readFileSync(codecPath, "utf8").replace(/^\.pragma library\s*/, "")
const sandbox = {}
vm.createContext(sandbox)
vm.runInContext(rawSource + "\n;globalThis.__exports = { CATEGORIES, CODECS, getCodec, defaultOptionsFor, filterCodecs, runCodec, runPipeline, reversePipeline, detectCandidates, utf8ByteLength, stringToUtf8Bytes, utf8BytesToString };", sandbox)
const C = sandbox.__exports

let passed = 0
let failed = 0

function test(name, fn) {
    try {
        fn()
        passed++
    } catch (err) {
        failed++
        console.error("FAIL:", name)
        console.error("  ", err.message)
    }
}

const SAMPLE_TEXTS = [
    "Hello, World!",
    "The quick brown fox jumps over the lazy dog 0123456789!@#$%^&*()",
    "UTF-8 test: café, naïve, 日本語, 🚀🔐",
    "\u0000leading zero byte\u0000"
]

// 1. Registry sanity
test("Registry has all expected codecs", () => {
    const ids = C.CODECS.map(c => c.id)
    for (const expected of [
        "base64", "base64url", "base32", "base36", "base58", "base62", "base85",
        "hex", "binary", "decimal", "octal",
        "url", "html", "unicode", "jsescape", "quotedprintable", "punycode", "json",
        "rot13", "rot47", "caesar", "atbash", "baconian", "railfence", "monoalphabetic",
        "affine", "vigenere", "gronsfeld", "beaufort", "autokey", "columnar",
        "playfair", "bifid", "morse",
        "aes128gcm", "aes256gcm", "chacha20poly1305",
        "xor", "hashes", "jwt", "magic"
    ]) {
        assert(ids.includes(expected), "Missing codec: " + expected)
    }
})

// 2. Round-trips for lossless byte/base codecs
for (const id of ["base64", "base64url", "base32", "base36", "base58", "base62", "base85", "hex", "binary", "decimal", "octal"]) {
    test(`Round-trip lossless: ${id}`, () => {
        for (const s of SAMPLE_TEXTS) {
            const enc = C.runCodec(id, s, true)
            const dec = C.runCodec(id, enc, false)
            assert.strictEqual(dec, s, `Mismatch for ${id} on ${JSON.stringify(s)}`)
        }
    })
}

// 3. Base64 & Base64URL specifics
test("Base64 & Base64URL vectors", () => {
    assert.strictEqual(C.runCodec("base64", "Hello, World!", true), "SGVsbG8sIFdvcmxkIQ==")
    assert.strictEqual(C.runCodec("base64", "SGVsbG8sIFdvcmxkIQ==", false), "Hello, World!")
    assert.strictEqual(C.runCodec("base64url", "subjects?_d=1", true), "c3ViamVjdHM_X2Q9MQ")
    assert.strictEqual(C.runCodec("base64url", "c3ViamVjdHM_X2Q9MQ", false), "subjects?_d=1")
    assert.strictEqual(C.runCodec("base64", "a", true, { padding: false }), "YQ")
    assert.throws(() => C.runCodec("base64", "!!!", false))
})

// 4. Base32 RFC 4648 vectors
test("Base32 RFC 4648 vectors", () => {
    assert.strictEqual(C.runCodec("base32", "foobar", true), "MZXW6YTBOI======")
    assert.strictEqual(C.runCodec("base32", "mzxw6ytboi", false), "foobar")
    assert.strictEqual(C.runCodec("base32", "foobar", true, { variant: "base32hex" }), "CPNMUOJ1E8======")
    assert.strictEqual(C.runCodec("base32", "CPNMUOJ1E8======", false, { variant: "base32hex" }), "foobar")
})

// 5. Base36 & Base62 integer + bytes modes
test("Base36 & Base62 integer mode", () => {
    assert.strictEqual(C.runCodec("base36", "123456", true, { mode: "integer" }), "2n9c")
    assert.strictEqual(C.runCodec("base36", "2N9C", false, { mode: "integer" }), "123456")
    assert.strictEqual(C.runCodec("base36", "123456", true, { mode: "integer", uppercase: true }), "2N9C")
    assert.strictEqual(C.runCodec("base62", "123456789012345678901234567890", true, { mode: "integer" }), "2aYls9bkamJJSwhr0")
    assert.strictEqual(C.runCodec("base62", "2aYls9bkamJJSwhr0", false, { mode: "integer" }), "123456789012345678901234567890")
    assert.strictEqual(C.runCodec("base36", "0", true, { mode: "integer" }), "0")
    assert.strictEqual(C.runCodec("base36", "-123456", true, { mode: "integer" }), "-2n9c")
    assert.strictEqual(C.runCodec("base36", "-2n9c", false, { mode: "integer" }), "-123456")
})

// 6. Base58 & Base85 vectors
test("Base58 & Base85 vectors", () => {
    assert.strictEqual(C.runCodec("base58", "Hello World!", true), "2NEpo7TZRRrLZSi2U")
    assert.strictEqual(C.runCodec("base58", "2NEpo7TZRRrLZSi2U", false), "Hello World!")
    // ASCII85 zero-compression 'z' and <~ ~> wrapper
    assert.strictEqual(C.runCodec("base85", "\u0000\u0000\u0000\u0000", true, { variant: "ascii85" }), "z")
    assert.strictEqual(C.runCodec("base85", "<~87cURD]j7BEbo80~>", false, { variant: "ascii85" }), "Hello world!")
    const rfc = C.runCodec("base85", "Hello, RFC 1924! 🚀", true, { variant: "rfc1924" })
    assert.strictEqual(C.runCodec("base85", rfc, false, { variant: "rfc1924" }), "Hello, RFC 1924! 🚀")
})

// 7. Hex / Binary / Decimal / Octal delimiters
test("Hex, Binary, Decimal, Octal options", () => {
    assert.strictEqual(C.runCodec("hex", "Hi", true, { delimiter: "\\x", uppercase: true }), "\\x48\\x69")
    assert.strictEqual(C.runCodec("hex", "\\x48\\x69", false), "Hi")
    assert.strictEqual(C.runCodec("hex", "0x48 0x69", false), "Hi")
    assert.strictEqual(C.runCodec("octal", "Hi", true, { delimiter: "\\" }), "\\110\\151")
    assert.strictEqual(C.runCodec("octal", "\\110\\151", false), "Hi")
    assert.strictEqual(C.runCodec("decimal", "Hi", true, { delimiter: ", " }), "72, 105")
    assert.strictEqual(C.runCodec("decimal", "72, 105", false), "Hi")
})

// 8. Web & Escapes
test("URL component, form, all-bytes, and double", () => {
    assert.strictEqual(C.runCodec("url", "a b/c?d=1", true, { variant: "component" }), "a%20b%2Fc%3Fd%3D1")
    assert.strictEqual(C.runCodec("url", "a b/c", true, { variant: "form" }), "a+b%2Fc")
    assert.strictEqual(C.runCodec("url", "a+b%2Fc", false, { variant: "form" }), "a b/c")
    assert.strictEqual(C.runCodec("url", "Hi", true, { variant: "all" }), "%48%69")
    assert.strictEqual(C.runCodec("url", "%48%69", false, { variant: "all" }), "Hi")
    assert.strictEqual(C.runCodec("url", "../etc", true, { variant: "double" }), "..%252Fetc")
    assert.strictEqual(C.runCodec("url", "..%252Fetc", false, { variant: "double" }), "../etc")
})

test("HTML entities including astral code points (emoji)", () => {
    assert.strictEqual(C.runCodec("html", "<script>'x'</script>", true, { format: "named" }), "&lt;script&gt;&#39;x&#39;&lt;/script&gt;")
    assert.strictEqual(C.runCodec("html", "&lt;script&gt;&#39;x&#39;&lt;/script&gt;", false), "<script>'x'</script>")
    const hexHtml = C.runCodec("html", "A🚀", true, { format: "hex" })
    assert.strictEqual(hexHtml, "&#x41;&#x1f680;")
    assert.strictEqual(C.runCodec("html", hexHtml, false), "A🚀")
    const decHtml = C.runCodec("html", "A🚀", true, { format: "decimal" })
    assert.strictEqual(C.runCodec("html", decHtml, false), "A🚀")
})

test("Unicode escapes (js, es6, codepoint)", () => {
    for (const fmt of ["js", "es6", "codepoint"]) {
        const enc = C.runCodec("unicode", "Hi café 🚀", true, { format: fmt })
        assert.strictEqual(C.runCodec("unicode", enc, false), "Hi café 🚀")
    }
    assert.strictEqual(C.runCodec("unicode", "Hi é", true, { format: "js", asciiOnly: true }), "Hi \\u00e9")
})

test("JS/C Escape, Quoted-Printable, Punycode, JSON", () => {
    const js = C.runCodec("jsescape", "line1\n\t\"quote\"\\é", true)
    assert.strictEqual(C.runCodec("jsescape", js, false), "line1\n\t\"quote\"\\é")

    const qp = C.runCodec("quotedprintable", "Café = 100% 🚀", true)
    assert.strictEqual(C.runCodec("quotedprintable", qp, false), "Café = 100% 🚀")

    assert.strictEqual(C.runCodec("punycode", "münchen.de", true), "xn--mnchen-3ya.de")
    assert.strictEqual(C.runCodec("punycode", "xn--mnchen-3ya.de", false), "münchen.de")
    assert.strictEqual(C.runCodec("punycode", "bücher.example", true), "xn--bcher-kva.example")

    assert.strictEqual(C.runCodec("json", '{"b":1,"a":2}', true, { sortKeys: true, indent: "2" }), '{\n  "a": 2,\n  "b": 1\n}')
    assert.strictEqual(C.runCodec("json", '{\n  "a": 1\n}', false), '{"a":1}')
    const jstr = C.runCodec("json", 'line1\n"quote"', true, { mode: "string" })
    assert.strictEqual(jstr, '"line1\\n\\"quote\\""')
    assert.strictEqual(C.runCodec("json", jstr, false, { mode: "string" }), 'line1\n"quote"')
})

// 9. Ciphers
test("ROT13, ROT47, Caesar, Atbash, Vigenere, Morse", () => {
    assert.strictEqual(C.runCodec("rot13", "Hello, World!", true), "Uryyb, Jbeyq!")
    assert.strictEqual(C.runCodec("rot13", "Uryyb, Jbeyq!", false), "Hello, World!")

    const r47 = C.runCodec("rot47", "Hello 123! ~", true)
    assert.strictEqual(C.runCodec("rot47", r47, false), "Hello 123! ~")

    assert.strictEqual(C.runCodec("caesar", "Attack at Dawn!", true, { shift: 3 }), "Dwwdfn dw Gdzq!")
    assert.strictEqual(C.runCodec("caesar", "Dwwdfn dw Gdzq!", false, { shift: 3 }), "Attack at Dawn!")
    const bf = C.runCodec("caesar", "Dwwdfn dw Gdzq!", false, { bruteForce: true })
    assert(bf.includes("ROT-03: Attack at Dawn!"))

    assert.strictEqual(C.runCodec("atbash", "AbC zYx", true), "ZyX aBc")
    assert.strictEqual(C.runCodec("atbash", "ZyX aBc", false), "AbC zYx")

    assert.strictEqual(C.runCodec("vigenere", "Attack at Dawn!", true, { key: "LEMON" }), "Lxfopv ef Rnhr!")
    assert.strictEqual(C.runCodec("vigenere", "Lxfopv ef Rnhr!", false, { key: "LEMON" }), "Attack at Dawn!")

    assert.strictEqual(C.runCodec("morse", "SOS 123", true), "... --- ... / .---- ..--- ...--")
    assert.strictEqual(C.runCodec("morse", "... --- ... / .---- ..--- ...--", false), "SOS 123")
})

test("Classical ciphers merged from v1.1.3 (Baconian, Rail Fence, Substitution, Affine, Gronsfeld, Beaufort, Autokey, Columnar, Playfair, Bifid)", () => {
    const sample = "Hello, World! 🚀 123"

    // Baconian (preserves case + non-letters via U+XXXX)
    const bac = C.runCodec("baconian", sample, true)
    assert.strictEqual(C.runCodec("baconian", bac, false), sample)

    // Rail Fence (rails + offset)
    const rf = C.runCodec("railfence", sample, true, { rails: 4, offset: 2 })
    assert.strictEqual(C.runCodec("railfence", rf, false, { rails: 4, offset: 2 }), sample)

    // Monoalphabetic substitution
    const sub = C.runCodec("monoalphabetic", sample, true, { alphabet: "QWERTYUIOPASDFGHJKLZXCVBNM" })
    assert.strictEqual(C.runCodec("monoalphabetic", sub, false, { alphabet: "QWERTYUIOPASDFGHJKLZXCVBNM" }), sample)
    assert.throws(() => C.runCodec("monoalphabetic", "abc", true, { alphabet: "AAA" }))

    // Affine
    const aff = C.runCodec("affine", sample, true, { multiplier: 5, offset: 8 })
    assert.strictEqual(C.runCodec("affine", aff, false, { multiplier: 5, offset: 8 }), sample)
    assert.throws(() => C.runCodec("affine", "abc", true, { multiplier: 4, offset: 8 }))

    // Gronsfeld
    const gro = C.runCodec("gronsfeld", sample, true, { key: "31415" })
    assert.strictEqual(C.runCodec("gronsfeld", gro, false, { key: "31415" }), sample)

    // Beaufort (self-inverse)
    const bea = C.runCodec("beaufort", sample, true, { key: "FORTIFICATION" })
    assert.strictEqual(C.runCodec("beaufort", bea, true, { key: "FORTIFICATION" }), sample)

    // Autokey
    const auto = C.runCodec("autokey", sample, true, { key: "QUEENLY" })
    assert.strictEqual(C.runCodec("autokey", auto, false, { key: "QUEENLY" }), sample)

    // Columnar transposition
    const col = C.runCodec("columnar", sample, true, { key: "ZEBRAS" })
    assert.strictEqual(C.runCodec("columnar", col, false, { key: "ZEBRAS" }), sample)

    // Playfair (5x5 I/J merged, uppercase letters)
    const pf = C.runCodec("playfair", "HIDE THE GOLD IN THE TREE STUMP", true, { key: "PLAYFAIR", filler: "X" })
    assert.strictEqual(pf.length % 2, 0)
    const pfDec = C.runCodec("playfair", pf, false, { key: "PLAYFAIR", filler: "X" })
    assert(pfDec.startsWith("HIDETHEGOLDINTHETREXESTUMP"))

    // Bifid
    const bif = C.runCodec("bifid", "FLEEATONCE", true, { key: "BGWKZQPNDSIOAXEFCLUMTHYVR", period: 5 })
    assert.strictEqual(C.runCodec("bifid", bif, false, { key: "BGWKZQPNDSIOAXEFCLUMTHYVR", period: 5 }), "FLEEATONCE")
})

test("Authenticated AEAD ciphers via plugin/aead.py (AES-128-GCM, AES-256-GCM, ChaCha20-Poly1305)", () => {
    const aeadPath = path.resolve(__dirname, "..", "plugin", "aead.py")
    function callAead(payload) {
        const out = execFileSync("python3", ["-B", aeadPath], {
            input: JSON.stringify(payload) + "\n",
            encoding: "utf8"
        })
        return JSON.parse(out)
    }

    for (const [codec, keyHexLen] of [["aes128gcm", 32], ["aes256gcm", 64], ["chacha20poly1305", 64]]) {
        const keyResp = callAead({ mode: "key", codec })
        assert.strictEqual(keyResp.key.length, keyHexLen)

        const msg = "Authenticated UTF-8 secret 🚀🔐"
        const aad = "header-context-v2"
        const enc = callAead({ mode: "encode", codec, value: msg, key: keyResp.key, aad })
        assert(enc.value && !enc.error, `Encrypt failed for ${codec}: ${enc.error}`)

        const dec = callAead({ mode: "decode", codec, value: enc.value, key: keyResp.key, aad })
        assert.strictEqual(dec.value, msg)

        // Wrong AAD must fail authentication
        const badAad = callAead({ mode: "decode", codec, value: enc.value, key: keyResp.key, aad: "wrong" })
        assert(badAad.error && badAad.error.includes("Authentication failed"))
    }
})

// 10. XOR
test("XOR text-to-hex and hex-to-text round-trip", () => {
    const enc = C.runCodec("xor", "secret payload 🚀", true, { key: "mykey", keyFormat: "text", ioFormat: "text-to-hex" })
    const dec = C.runCodec("xor", enc, true, { key: "mykey", keyFormat: "text", ioFormat: "hex-to-text" })
    assert.strictEqual(dec, "secret payload 🚀")

    const encHexKey = C.runCodec("xor", "hello", true, { key: "deadbeef", keyFormat: "hex", ioFormat: "text-to-hex" })
    assert.strictEqual(C.runCodec("xor", encHexKey, true, { key: "deadbeef", keyFormat: "hex", ioFormat: "hex-to-text" }), "hello")
})

// 11. Cryptographic hashes verified against Node's native crypto module + known CRC32
test("Hashes match Node crypto (MD5, SHA-1, SHA-256, SHA-512) and IEEE CRC32", () => {
    const vectors = [
        "",
        "abc",
        "The quick brown fox jumps over the lazy dog",
        "abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu",
        "UTF-8 emoji 🚀🔐 café"
    ]
    for (const v of vectors) {
        for (const [algo, nodeAlgo] of [["md5", "md5"], ["sha1", "sha1"], ["sha256", "sha256"], ["sha512", "sha512"]]) {
            const expected = crypto.createHash(nodeAlgo).update(v, "utf8").digest("hex")
            const actual = C.runCodec("hashes", v, true, { algorithm: algo })
            assert.strictEqual(actual, expected, `${algo} mismatch on ${JSON.stringify(v)}`)
        }
    }
    assert.strictEqual(C.runCodec("hashes", "123456789", true, { algorithm: "crc32" }), "cbf43926")
    assert.strictEqual(C.runCodec("hashes", "", true, { algorithm: "crc32" }), "00000000")
})

// 12. JWT & Magic Auto-Detect
test("JWT inspector", () => {
    const token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"
    const out = C.runCodec("jwt", token, true)
    assert(out.includes('"alg": "HS256"'))
    assert(out.includes('"name": "John Doe"'))
    assert(out.includes("32 bytes"))
})

test("Auto-Detect Magic identifies common formats", () => {
    const b64 = C.detectCandidates("SGVsbG8sIFdvcmxkIQ==")
    assert.strictEqual(b64[0].codecId, "base64")
    assert.strictEqual(b64[0].preview, "Hello, World!")

    const morse = C.detectCandidates("... --- ...")
    assert.strictEqual(morse[0].codecId, "morse")
    assert.strictEqual(morse[0].preview, "SOS")

    const puny = C.detectCandidates("xn--mnchen-3ya.de")
    assert.strictEqual(puny[0].codecId, "punycode")
    assert.strictEqual(puny[0].preview, "münchen.de")
})

// 13. Pipeline & Reverse Pipeline
test("Pipeline chaining and reversal", () => {
    const steps = [
        { codecId: "rot13", encodeDirection: true, options: {} },
        { codecId: "base64", encodeDirection: true, options: { variant: "urlsafe", padding: false } },
        { codecId: "url", encodeDirection: true, options: { variant: "all" } }
    ]
    const fwd = C.runPipeline("Secret Flag {42}!", steps)
    assert.strictEqual(fwd.error, "")
    const revPlan = C.reversePipeline(steps)
    assert.strictEqual(revPlan.warnings.length, 0)
    const back = C.runPipeline(fwd.output, revPlan.steps)
    assert.strictEqual(back.error, "")
    assert.strictEqual(back.output, "Secret Flag {42}!")
})

console.log(`\nResults: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
