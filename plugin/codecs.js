.pragma library

// Encode Lab - Pure JS Codec Engine (QML V4 & Node.js compatible)

// ============================================================================
// UTF-8 & Byte Utilities
// ============================================================================

function stringToUtf8Bytes(str) {
    var bytes = []
    for (var i = 0; i < str.length; i++) {
        var cp = str.codePointAt(i)
        if (cp > 0xffff) i++
        if (cp < 0x80) {
            bytes.push(cp)
        } else if (cp < 0x800) {
            bytes.push(0xc0 | (cp >> 6))
            bytes.push(0x80 | (cp & 0x3f))
        } else if (cp < 0x10000) {
            bytes.push(0xe0 | (cp >> 12))
            bytes.push(0x80 | ((cp >> 6) & 0x3f))
            bytes.push(0x80 | (cp & 0x3f))
        } else {
            bytes.push(0xf0 | (cp >> 18))
            bytes.push(0x80 | ((cp >> 12) & 0x3f))
            bytes.push(0x80 | ((cp >> 6) & 0x3f))
            bytes.push(0x80 | (cp & 0x3f))
        }
    }
    return bytes
}

function utf8BytesToString(bytes, strict) {
    var out = ""
    var i = 0
    while (i < bytes.length) {
        var b0 = bytes[i] & 0xff
        if (b0 < 0x80) {
            out += String.fromCharCode(b0)
            i += 1
        } else if ((b0 & 0xe0) === 0xc0) {
            if (i + 1 >= bytes.length) {
                if (strict) throw new Error("Truncated UTF-8 sequence")
                out += "\uFFFD"; i += 1; continue
            }
            var b1 = bytes[i + 1] & 0xff
            if ((b1 & 0xc0) !== 0x80) {
                if (strict) throw new Error("Invalid UTF-8 continuation byte")
                out += "\uFFFD"; i += 1; continue
            }
            var cp2 = ((b0 & 0x1f) << 6) | (b1 & 0x3f)
            if (cp2 < 0x80) {
                if (strict) throw new Error("Overlong UTF-8 sequence")
                out += "\uFFFD"; i += 2; continue
            }
            out += String.fromCodePoint(cp2)
            i += 2
        } else if ((b0 & 0xf0) === 0xe0) {
            if (i + 2 >= bytes.length) {
                if (strict) throw new Error("Truncated UTF-8 sequence")
                out += "\uFFFD"; i += 1; continue
            }
            var c1 = bytes[i + 1] & 0xff
            var c2 = bytes[i + 2] & 0xff
            if ((c1 & 0xc0) !== 0x80 || (c2 & 0xc0) !== 0x80) {
                if (strict) throw new Error("Invalid UTF-8 continuation byte")
                out += "\uFFFD"; i += 1; continue
            }
            var cp3 = ((b0 & 0x0f) << 12) | ((c1 & 0x3f) << 6) | (c2 & 0x3f)
            if (cp3 < 0x800 || (cp3 >= 0xd800 && cp3 <= 0xdfff)) {
                if (strict) throw new Error("Invalid UTF-8 code point")
                out += "\uFFFD"; i += 3; continue
            }
            out += String.fromCodePoint(cp3)
            i += 3
        } else if ((b0 & 0xf8) === 0xf0) {
            if (i + 3 >= bytes.length) {
                if (strict) throw new Error("Truncated UTF-8 sequence")
                out += "\uFFFD"; i += 1; continue
            }
            var d1 = bytes[i + 1] & 0xff
            var d2 = bytes[i + 2] & 0xff
            var d3 = bytes[i + 3] & 0xff
            if ((d1 & 0xc0) !== 0x80 || (d2 & 0xc0) !== 0x80 || (d3 & 0xc0) !== 0x80) {
                if (strict) throw new Error("Invalid UTF-8 continuation byte")
                out += "\uFFFD"; i += 1; continue
            }
            var cp4 = ((b0 & 0x07) << 18) | ((d1 & 0x3f) << 12) | ((d2 & 0x3f) << 6) | (d3 & 0x3f)
            if (cp4 < 0x10000 || cp4 > 0x10ffff) {
                if (strict) throw new Error("Invalid UTF-8 code point")
                out += "\uFFFD"; i += 4; continue
            }
            out += String.fromCodePoint(cp4)
            i += 4
        } else {
            if (strict) throw new Error("Invalid UTF-8 leading byte 0x" + b0.toString(16))
            out += "\uFFFD"
            i += 1
        }
    }
    return out
}

function utf8ByteLength(str) {
    return stringToUtf8Bytes(str).length
}

function bytesToHex(bytes, delimiter, uppercase) {
    var parts = []
    for (var i = 0; i < bytes.length; i++) {
        var h = (bytes[i] & 0xff).toString(16)
        if (h.length === 1) h = "0" + h
        if (uppercase) h = h.toUpperCase()
        parts.push(h)
    }
    if (delimiter === "\\x") {
        return parts.length ? "\\x" + parts.join("\\x") : ""
    }
    if (delimiter === "0x") {
        return parts.length ? "0x" + parts.join(" 0x") : ""
    }
    return parts.join(delimiter === undefined ? " " : delimiter)
}

function hexToBytes(str) {
    var cleaned = str.replace(/0x/gi, "").replace(/\\x/gi, "").replace(/[\s:,;-]+/g, "")
    if (cleaned.length === 0) return []
    if (/[^0-9a-fA-F]/.test(cleaned)) {
        throw new Error("Invalid hex character")
    }
    if (cleaned.length % 2 !== 0) {
        throw new Error("Hex digit count must be even")
    }
    var bytes = []
    for (var i = 0; i < cleaned.length; i += 2) {
        bytes.push(parseInt(cleaned.substr(i, 2), 16))
    }
    return bytes
}

// Arbitrary-radix byte-array conversion (lossless, preserves leading zero bytes)
function bytesToBaseN(bytes, alphabet) {
    if (bytes.length === 0) return ""
    var base = alphabet.length
    var leadingZeros = 0
    while (leadingZeros < bytes.length && bytes[leadingZeros] === 0) {
        leadingZeros++
    }
    var digits = [0]
    for (var i = leadingZeros; i < bytes.length; i++) {
        var carry = bytes[i] & 0xff
        for (var j = 0; j < digits.length; j++) {
            carry += digits[j] << 8
            digits[j] = carry % base
            carry = Math.floor(carry / base)
        }
        while (carry > 0) {
            digits.push(carry % base)
            carry = Math.floor(carry / base)
        }
    }
    var out = ""
    for (var z = 0; z < leadingZeros; z++) {
        out += alphabet[0]
    }
    if (leadingZeros < bytes.length) {
        for (var k = digits.length - 1; k >= 0; k--) {
            out += alphabet[digits[k]]
        }
    }
    return out
}

function baseNToBytes(str, alphabet, caseInsensitive) {
    var clean = str.replace(/\s+/g, "")
    if (clean.length === 0) return []
    var base = alphabet.length
    var map = {}
    for (var m = 0; m < base; m++) {
        var ch = alphabet[m]
        map[ch] = m
        if (caseInsensitive) {
            map[ch.toLowerCase()] = m
            map[ch.toUpperCase()] = m
        }
    }
    var leadingZeros = 0
    var zeroChar = alphabet[0]
    while (leadingZeros < clean.length &&
           (caseInsensitive ? clean[leadingZeros].toLowerCase() === zeroChar.toLowerCase() : clean[leadingZeros] === zeroChar)) {
        leadingZeros++
    }
    var bytes = [0]
    for (var i = leadingZeros; i < clean.length; i++) {
        var val = map[clean[i]]
        if (val === undefined) {
            throw new Error("Invalid character '" + clean[i] + "' for Base" + base)
        }
        var carry = val
        for (var j = 0; j < bytes.length; j++) {
            carry += bytes[j] * base
            bytes[j] = carry & 0xff
            carry = carry >> 8
        }
        while (carry > 0) {
            bytes.push(carry & 0xff)
            carry = carry >> 8
        }
    }
    var out = []
    for (var z = 0; z < leadingZeros; z++) {
        out.push(0)
    }
    if (leadingZeros < clean.length) {
        for (var k = bytes.length - 1; k >= 0; k--) {
            out.push(bytes[k])
        }
    }
    return out
}

// Arbitrary-precision decimal integer string <-> BaseN
function decimalIntToBaseN(decStr, alphabet) {
    var trimmed = decStr.trim()
    if (!/^-?[0-9]+$/.test(trimmed)) {
        throw new Error("Expected a base-10 integer (e.g. 123456)")
    }
    var neg = trimmed[0] === "-"
    var digits = (neg ? trimmed.slice(1) : trimmed).replace(/^0+/, "")
    if (digits.length === 0) return alphabet[0]
    var base = alphabet.length
    var num = []
    for (var i = 0; i < digits.length; i++) num.push(digits.charCodeAt(i) - 48)
    var out = []
    while (num.length > 0) {
        var next = []
        var rem = 0
        for (var j = 0; j < num.length; j++) {
            var cur = rem * 10 + num[j]
            var q = Math.floor(cur / base)
            rem = cur % base
            if (next.length > 0 || q > 0) next.push(q)
        }
        out.push(alphabet[rem])
        num = next
    }
    out.reverse()
    return (neg ? "-" : "") + out.join("")
}

function baseNToDecimalInt(str, alphabet, caseInsensitive) {
    var trimmed = str.trim()
    if (trimmed.length === 0) return ""
    var neg = trimmed[0] === "-"
    var body = neg ? trimmed.slice(1) : trimmed
    if (body.length === 0) throw new Error("Empty integer")
    var base = alphabet.length
    var map = {}
    for (var m = 0; m < base; m++) {
        map[alphabet[m]] = m
        if (caseInsensitive) {
            map[alphabet[m].toLowerCase()] = m
            map[alphabet[m].toUpperCase()] = m
        }
    }
    var dec = [0]
    for (var i = 0; i < body.length; i++) {
        var val = map[body[i]]
        if (val === undefined) throw new Error("Invalid character '" + body[i] + "' for Base" + base)
        var carry = val
        for (var j = 0; j < dec.length; j++) {
            carry += dec[j] * base
            dec[j] = carry % 10
            carry = Math.floor(carry / 10)
        }
        while (carry > 0) {
            dec.push(carry % 10)
            carry = Math.floor(carry / 10)
        }
    }
    var out = ""
    for (var k = dec.length - 1; k >= 0; k--) out += String(dec[k])
    return (neg && out !== "0" ? "-" : "") + out
}

// ============================================================================
// Base & Byte Codecs
// ============================================================================

var B64_STD = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
var B64_URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

function base64Encode(str, opts) {
    var urlsafe = opts && opts.variant === "urlsafe"
    var pad = opts && opts.padding !== undefined ? !!opts.padding : !urlsafe
    var chars = urlsafe ? B64_URL : B64_STD
    var bytes = stringToUtf8Bytes(str)
    var out = ""
    for (var i = 0; i < bytes.length; i += 3) {
        var b0 = bytes[i]
        var b1 = (i + 1 < bytes.length) ? bytes[i + 1] : 0
        var b2 = (i + 2 < bytes.length) ? bytes[i + 2] : 0
        var triplet = (b0 << 16) | (b1 << 8) | b2
        out += chars[(triplet >> 18) & 63]
        out += chars[(triplet >> 12) & 63]
        if (i + 1 < bytes.length) out += chars[(triplet >> 6) & 63]
        else if (pad) out += "="
        if (i + 2 < bytes.length) out += chars[triplet & 63]
        else if (pad) out += "="
    }
    return out
}

function base64DecodeBytes(str) {
    var clean = str.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/")
    if (clean.length === 0) return []
    if (clean.length % 4 === 1) throw new Error("Invalid Base64 length")
    while (clean.length % 4 !== 0) clean += "="
    var bytes = []
    for (var i = 0; i < clean.length; i += 4) {
        var c0 = B64_STD.indexOf(clean[i])
        var c1 = B64_STD.indexOf(clean[i + 1])
        var c2 = clean[i + 2] === "=" ? -1 : B64_STD.indexOf(clean[i + 2])
        var c3 = clean[i + 3] === "=" ? -1 : B64_STD.indexOf(clean[i + 3])
        if (c0 < 0 || c1 < 0 || (clean[i + 2] !== "=" && c2 < 0) || (clean[i + 3] !== "=" && c3 < 0)) {
            throw new Error("Invalid Base64 character")
        }
        bytes.push((c0 << 2) | (c1 >> 4))
        if (c2 >= 0) bytes.push(((c1 & 15) << 4) | (c2 >> 2))
        if (c3 >= 0) bytes.push(((c2 & 3) << 6) | c3)
    }
    return bytes
}

function base64Decode(str) {
    return utf8BytesToString(base64DecodeBytes(str), false)
}

var B32_RFC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
var B32_HEX = "0123456789ABCDEFGHIJKLMNOPQRSTUV"

function base32Encode(str, opts) {
    var alphabet = (opts && opts.variant === "base32hex") ? B32_HEX : B32_RFC
    var pad = opts && opts.padding !== undefined ? !!opts.padding : true
    var bytes = stringToUtf8Bytes(str)
    var out = ""
    var buffer = 0
    var bitsLeft = 0
    for (var i = 0; i < bytes.length; i++) {
        buffer = (buffer << 8) | bytes[i]
        bitsLeft += 8
        while (bitsLeft >= 5) {
            out += alphabet[(buffer >> (bitsLeft - 5)) & 31]
            bitsLeft -= 5
        }
    }
    if (bitsLeft > 0) {
        out += alphabet[(buffer << (5 - bitsLeft)) & 31]
    }
    if (pad) {
        while (out.length % 8 !== 0) out += "="
    }
    return out
}

function base32Decode(str, opts) {
    var alphabet = (opts && opts.variant === "base32hex") ? B32_HEX : B32_RFC
    var clean = str.replace(/[\s-]+/g, "").replace(/=+$/, "").toUpperCase()
    if (clean.length === 0) return ""
    var bytes = []
    var buffer = 0
    var bitsLeft = 0
    for (var i = 0; i < clean.length; i++) {
        var val = alphabet.indexOf(clean[i])
        if (val < 0) throw new Error("Invalid Base32 character '" + clean[i] + "'")
        buffer = (buffer << 5) | val
        bitsLeft += 5
        if (bitsLeft >= 8) {
            bytes.push((buffer >> (bitsLeft - 8)) & 0xff)
            bitsLeft -= 8
        }
    }
    return utf8BytesToString(bytes, false)
}

var B36_LOWER = "0123456789abcdefghijklmnopqrstuvwxyz"
var B36_UPPER = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
var B58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
var B62_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
var B85_RFC1924 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%&()*+-;<=>?@^_`{|}~"

function base36Encode(str, opts) {
    var alphabet = (opts && opts.uppercase) ? B36_UPPER : B36_LOWER
    if (opts && opts.mode === "integer") {
        return decimalIntToBaseN(str, alphabet)
    }
    return bytesToBaseN(stringToUtf8Bytes(str), alphabet)
}

function base36Decode(str, opts) {
    var alphabet = B36_LOWER
    if (opts && opts.mode === "integer") {
        return baseNToDecimalInt(str, alphabet, true)
    }
    return utf8BytesToString(baseNToBytes(str, alphabet, true), false)
}

function base58Encode(str) {
    return bytesToBaseN(stringToUtf8Bytes(str), B58_ALPHABET)
}

function base58Decode(str) {
    return utf8BytesToString(baseNToBytes(str, B58_ALPHABET, false), false)
}

function base62Encode(str, opts) {
    if (opts && opts.mode === "integer") {
        return decimalIntToBaseN(str, B62_ALPHABET)
    }
    return bytesToBaseN(stringToUtf8Bytes(str), B62_ALPHABET)
}

function base62Decode(str, opts) {
    if (opts && opts.mode === "integer") {
        return baseNToDecimalInt(str, B62_ALPHABET, false)
    }
    return utf8BytesToString(baseNToBytes(str, B62_ALPHABET, false), false)
}

function base85Encode(str, opts) {
    var rfc = opts && opts.variant === "rfc1924"
    var bytes = stringToUtf8Bytes(str)
    var out = ""
    for (var i = 0; i < bytes.length; i += 4) {
        var chunkLen = Math.min(4, bytes.length - i)
        var b0 = bytes[i]
        var b1 = chunkLen > 1 ? bytes[i + 1] : 0
        var b2 = chunkLen > 2 ? bytes[i + 2] : 0
        var b3 = chunkLen > 3 ? bytes[i + 3] : 0
        var val = (((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0)
        if (!rfc && chunkLen === 4 && val === 0) {
            out += "z"
            continue
        }
        var chars = []
        var tmp = val
        for (var j = 4; j >= 0; j--) {
            var digit = tmp % 85
            tmp = Math.floor(tmp / 85)
            chars[j] = rfc ? B85_RFC1924[digit] : String.fromCharCode(digit + 33)
        }
        out += chars.slice(0, chunkLen + 1).join("")
    }
    return out
}

function base85Decode(str, opts) {
    var rfc = opts && opts.variant === "rfc1924"
    var clean = str.trim()
    if (!rfc && clean.slice(0, 2) === "<~" && clean.slice(-2) === "~>") {
        clean = clean.slice(2, -2)
    }
    clean = clean.replace(/\s+/g, "")
    if (clean.length === 0) return ""
    var bytes = []
    var group = []
    for (var i = 0; i < clean.length; i++) {
        var ch = clean[i]
        if (!rfc && ch === "z") {
            if (group.length !== 0) throw new Error("Unexpected 'z' inside ASCII85 group")
            bytes.push(0, 0, 0, 0)
            continue
        }
        var v = rfc ? B85_RFC1924.indexOf(ch) : (ch.charCodeAt(0) - 33)
        if (v < 0 || v >= 85) throw new Error("Invalid Base85 character '" + ch + "'")
        group.push(v)
        if (group.length === 5) {
            var num = ((((group[0] * 85 + group[1]) * 85 + group[2]) * 85 + group[3]) * 85 + group[4])
            if (num > 0xffffffff) throw new Error("Base85 block overflow")
            bytes.push((num >>> 24) & 0xff, (num >>> 16) & 0xff, (num >>> 8) & 0xff, num & 0xff)
            group = []
        }
    }
    if (group.length === 1) throw new Error("Invalid trailing single Base85 character")
    if (group.length > 1) {
        var padCount = 5 - group.length
        for (var p = 0; p < padCount; p++) group.push(84)
        var tail = ((((group[0] * 85 + group[1]) * 85 + group[2]) * 85 + group[3]) * 85 + group[4])
        if (tail > 0xffffffff) throw new Error("Base85 tail overflow")
        var tailBytes = [(tail >>> 24) & 0xff, (tail >>> 16) & 0xff, (tail >>> 8) & 0xff, tail & 0xff]
        for (var k = 0; k < 4 - padCount; k++) bytes.push(tailBytes[k])
    }
    return utf8BytesToString(bytes, false)
}

function hexEncode(str, opts) {
    var delim = opts && opts.delimiter !== undefined ? opts.delimiter : " "
    var upper = !!(opts && opts.uppercase)
    return bytesToHex(stringToUtf8Bytes(str), delim, upper)
}

function hexDecode(str) {
    return utf8BytesToString(hexToBytes(str), false)
}

function binaryEncode(str, opts) {
    var delim = opts && opts.delimiter !== undefined ? opts.delimiter : " "
    var bytes = stringToUtf8Bytes(str)
    var parts = []
    for (var i = 0; i < bytes.length; i++) {
        var b = bytes[i].toString(2)
        while (b.length < 8) b = "0" + b
        parts.push(b)
    }
    return parts.join(delim)
}

function binaryDecode(str) {
    var clean = str.replace(/0b/gi, "").replace(/[\s,;-]+/g, "")
    if (clean.length === 0) return ""
    if (/[^01]/.test(clean)) throw new Error("Invalid binary character")
    if (clean.length % 8 !== 0) throw new Error("Binary bit count must be a multiple of 8")
    var bytes = []
    for (var i = 0; i < clean.length; i += 8) {
        bytes.push(parseInt(clean.substr(i, 8), 2))
    }
    return utf8BytesToString(bytes, false)
}

function decimalEncode(str, opts) {
    var delim = opts && opts.delimiter !== undefined ? opts.delimiter : " "
    var bytes = stringToUtf8Bytes(str)
    var parts = []
    for (var i = 0; i < bytes.length; i++) parts.push(String(bytes[i]))
    return parts.join(delim)
}

function decimalDecode(str) {
    var tokens = str.trim().split(/[\s,;]+/)
    if (tokens.length === 1 && tokens[0] === "") return ""
    var bytes = []
    for (var i = 0; i < tokens.length; i++) {
        if (!/^\d+$/.test(tokens[i])) throw new Error("Invalid decimal byte '" + tokens[i] + "'")
        var v = parseInt(tokens[i], 10)
        if (v < 0 || v > 255) throw new Error("Byte out of range (0-255): " + v)
        bytes.push(v)
    }
    return utf8BytesToString(bytes, false)
}

function octalEncode(str, opts) {
    var delim = opts && opts.delimiter !== undefined ? opts.delimiter : " "
    var bytes = stringToUtf8Bytes(str)
    var parts = []
    for (var i = 0; i < bytes.length; i++) {
        var o = bytes[i].toString(8)
        while (o.length < 3) o = "0" + o
        parts.push(o)
    }
    if (delim === "\\") {
        return parts.length ? "\\" + parts.join("\\") : ""
    }
    return parts.join(delim)
}

function octalDecode(str) {
    var cleaned = str.replace(/0o/gi, " ").replace(/\\/g, " ").trim()
    if (cleaned.length === 0) return ""
    var tokens = cleaned.split(/[\s,;]+/)
    var bytes = []
    for (var i = 0; i < tokens.length; i++) {
        if (!/^[0-7]{1,3}$/.test(tokens[i])) throw new Error("Invalid octal byte '" + tokens[i] + "'")
        var v = parseInt(tokens[i], 8)
        if (v > 255) throw new Error("Octal byte out of range (0-377): " + tokens[i])
        bytes.push(v)
    }
    return utf8BytesToString(bytes, false)
}

// ============================================================================
// Web, String & Protocol Codecs
// ============================================================================

function urlEncode(str, opts) {
    var variant = (opts && opts.variant) || "component"
    if (variant === "form") {
        return encodeURIComponent(str).replace(/%20/g, "+")
    }
    if (variant === "all") {
        var bytes = stringToUtf8Bytes(str)
        var out = ""
        for (var i = 0; i < bytes.length; i++) {
            var h = bytes[i].toString(16).toUpperCase()
            out += "%" + (h.length === 1 ? "0" + h : h)
        }
        return out
    }
    if (variant === "double") {
        return encodeURIComponent(encodeURIComponent(str))
    }
    return encodeURIComponent(str)
}

function urlDecode(str, opts) {
    var variant = (opts && opts.variant) || "component"
    if (variant === "double") {
        var once = decodeURIComponent(str.replace(/\+/g, " "))
        return decodeURIComponent(once.replace(/\+/g, " "))
    }
    if (variant === "form") {
        return decodeURIComponent(str.replace(/\+/g, " "))
    }
    return decodeURIComponent(str.replace(/\+/g, " "))
}

var HTML_NAMED_MAP = {
    "amp": "&", "lt": "<", "gt": ">", "quot": "\"", "apos": "'",
    "nbsp": "\u00A0", "copy": "\u00A9", "reg": "\u00AE", "trade": "\u2122",
    "mdash": "\u2014", "ndash": "\u2013", "hellip": "\u2026",
    "laquo": "\u00AB", "raquo": "\u00BB", "bull": "\u2022"
}

function htmlEncode(str, opts) {
    var fmt = (opts && opts.format) || "named"
    if (fmt === "decimal" || fmt === "hex") {
        var out = ""
        for (var i = 0; i < str.length; i++) {
            var cp = str.codePointAt(i)
            if (cp > 0xffff) i++
            out += (fmt === "hex") ? ("&#x" + cp.toString(16) + ";") : ("&#" + cp + ";")
        }
        return out
    }
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;")
}

function htmlDecode(str) {
    return str.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, function(full, body) {
        if (body[0] === "#") {
            var code = (body[1] === "x" || body[1] === "X")
                ? parseInt(body.slice(2), 16)
                : parseInt(body.slice(1), 10)
            if (isNaN(code) || code < 0 || code > 0x10ffff) return full
            return String.fromCodePoint(code)
        }
        return HTML_NAMED_MAP[body] !== undefined ? HTML_NAMED_MAP[body] : full
    })
}

function unicodeEncode(str, opts) {
    var fmt = (opts && opts.format) || "js"
    var asciiOnly = !!(opts && opts.asciiOnly)
    var out = ""
    for (var i = 0; i < str.length; i++) {
        var cp = str.codePointAt(i)
        if (cp > 0xffff) i++
        if (asciiOnly && cp >= 0x20 && cp <= 0x7e) {
            out += String.fromCodePoint(cp)
            continue
        }
        if (fmt === "codepoint") {
            var h = cp.toString(16).toUpperCase()
            while (h.length < 4) h = "0" + h
            out += (out.length > 0 && out[out.length - 1] !== " " ? " " : "") + "U+" + h
        } else if (fmt === "es6") {
            out += "\\u{" + cp.toString(16) + "}"
        } else {
            if (cp <= 0xffff) {
                var h4 = cp.toString(16)
                while (h4.length < 4) h4 = "0" + h4
                out += "\\u" + h4
            } else {
                var adj = cp - 0x10000
                var hi = (0xd800 + (adj >> 10)).toString(16)
                var lo = (0xdc00 + (adj & 0x3ff)).toString(16)
                out += "\\u" + hi + "\\u" + lo
            }
        }
    }
    return out
}

function unicodeDecode(str) {
    var trimmed = str.trim()
    if (/^(?:U\+[0-9a-fA-F]{4,6}\s*)+$/.test(trimmed)) {
        return trimmed.replace(/U\+([0-9a-fA-F]{4,6})\s*/g, function(_, h) {
            var cp = parseInt(h, 16)
            if (cp > 0x10ffff) throw new Error("Code point out of range: U+" + h)
            return String.fromCodePoint(cp)
        })
    }
    return str
        .replace(/\\u\{([0-9a-fA-F]+)\}/g, function(_, h) {
            var cp = parseInt(h, 16)
            if (cp > 0x10ffff) throw new Error("Code point out of range: \\u{" + h + "}")
            return String.fromCodePoint(cp)
        })
        .replace(/\\U([0-9a-fA-F]{8})/g, function(_, h) {
            var cp = parseInt(h, 16)
            if (cp > 0x10ffff) throw new Error("Code point out of range: \\U" + h)
            return String.fromCodePoint(cp)
        })
        .replace(/\\u([0-9a-fA-F]{4})/g, function(_, h) {
            return String.fromCharCode(parseInt(h, 16))
        })
}

function jsEscapeEncode(str) {
    var out = ""
    for (var i = 0; i < str.length; i++) {
        var c = str.charCodeAt(i)
        if (c === 0x5c) out += "\\\\"
        else if (c === 0x22) out += "\\\""
        else if (c === 0x27) out += "\\'"
        else if (c === 0x0a) out += "\\n"
        else if (c === 0x0d) out += "\\r"
        else if (c === 0x09) out += "\\t"
        else if (c === 0x08) out += "\\b"
        else if (c === 0x0c) out += "\\f"
        else if (c === 0x0b) out += "\\v"
        else if (c === 0x00) out += "\\0"
        else if (c < 0x20 || c === 0x7f) {
            var hx = c.toString(16)
            out += "\\x" + (hx.length === 1 ? "0" + hx : hx)
        } else if (c > 0x7e) {
            var hu = c.toString(16)
            while (hu.length < 4) hu = "0" + hu
            out += "\\u" + hu
        } else {
            out += str[i]
        }
    }
    return out
}

function jsEscapeDecode(str) {
    return str.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[0-7]{1,3}|[\\'"nrtbfv0])/g, function(_, seq) {
        if (seq === "\\") return "\\"
        if (seq === "\"") return "\""
        if (seq === "'") return "'"
        if (seq === "n") return "\n"
        if (seq === "r") return "\r"
        if (seq === "t") return "\t"
        if (seq === "b") return "\b"
        if (seq === "f") return "\f"
        if (seq === "v") return "\v"
        if (seq === "0") return "\0"
        if (seq[0] === "x") return String.fromCharCode(parseInt(seq.slice(1), 16))
        if (seq[0] === "u") {
            if (seq[1] === "{") return String.fromCodePoint(parseInt(seq.slice(2, -1), 16))
            return String.fromCharCode(parseInt(seq.slice(1), 16))
        }
        return String.fromCharCode(parseInt(seq, 8))
    })
}

function quotedPrintableEncode(str) {
    var bytes = stringToUtf8Bytes(str)
    var out = ""
    var lineLen = 0
    for (var i = 0; i < bytes.length; i++) {
        var b = bytes[i]
        if (b === 0x0d && i + 1 < bytes.length && bytes[i + 1] === 0x0a) {
            out += "\r\n"; lineLen = 0; i++; continue
        }
        if (b === 0x0a) {
            out += "\n"; lineLen = 0; continue
        }
        var isTrailingSpace = (b === 0x20 || b === 0x09) &&
            (i + 1 === bytes.length || bytes[i + 1] === 0x0a || bytes[i + 1] === 0x0d)
        var token
        if (!isTrailingSpace && ((b >= 33 && b <= 126 && b !== 61) || b === 32 || b === 9)) {
            token = String.fromCharCode(b)
        } else {
            var h = b.toString(16).toUpperCase()
            token = "=" + (h.length === 1 ? "0" + h : h)
        }
        if (lineLen + token.length > 75) {
            out += "=\r\n"
            lineLen = 0
        }
        out += token
        lineLen += token.length
    }
    return out
}

function quotedPrintableDecode(str) {
    var unfolded = str.replace(/=\r?\n/g, "")
    var bytes = []
    for (var i = 0; i < unfolded.length; i++) {
        if (unfolded[i] === "=" && i + 2 < unfolded.length && /^[0-9a-fA-F]{2}$/.test(unfolded.substr(i + 1, 2))) {
            bytes.push(parseInt(unfolded.substr(i + 1, 2), 16))
            i += 2
        } else {
            var b = stringToUtf8Bytes(unfolded[i])
            for (var j = 0; j < b.length; j++) bytes.push(b[j])
        }
    }
    return utf8BytesToString(bytes, false)
}

// RFC 3492 Punycode
var PUNY_BASE = 36
var PUNY_TMIN = 1
var PUNY_TMAX = 26
var PUNY_SKEW = 38
var PUNY_DAMP = 700
var PUNY_INITIAL_BIAS = 72
var PUNY_INITIAL_N = 128

function punyAdapt(delta, numPoints, firstTime) {
    delta = firstTime ? Math.floor(delta / PUNY_DAMP) : (delta >> 1)
    delta += Math.floor(delta / numPoints)
    var k = 0
    while (delta > (((PUNY_BASE - PUNY_TMIN) * PUNY_TMAX) >> 1)) {
        delta = Math.floor(delta / (PUNY_BASE - PUNY_TMIN))
        k += PUNY_BASE
    }
    return Math.floor(k + (((PUNY_BASE - PUNY_TMIN + 1) * delta) / (delta + PUNY_SKEW)))
}

function punyDigitToBasic(digit) {
    return digit + 22 + 75 * (digit < 26 ? 1 : 0)
}

function punyBasicToDigit(code) {
    if (code - 48 < 10) return code - 22
    if (code - 65 < 26) return code - 65
    if (code - 97 < 26) return code - 97
    return PUNY_BASE
}

function punyEncodeLabel(input) {
    var codePoints = []
    for (var i = 0; i < input.length; i++) {
        var cp = input.codePointAt(i)
        if (cp > 0xffff) i++
        codePoints.push(cp)
    }
    var output = []
    var basicCount = 0
    for (var j = 0; j < codePoints.length; j++) {
        if (codePoints[j] < 0x80) {
            output.push(String.fromCharCode(codePoints[j]))
            basicCount++
        }
    }
    var h = basicCount
    if (basicCount > 0) output.push("-")
    var n = PUNY_INITIAL_N
    var delta = 0
    var bias = PUNY_INITIAL_BIAS
    while (h < codePoints.length) {
        var m = 0x7fffffff
        for (var k = 0; k < codePoints.length; k++) {
            if (codePoints[k] >= n && codePoints[k] < m) m = codePoints[k]
        }
        delta += (m - n) * (h + 1)
        n = m
        for (var c = 0; c < codePoints.length; c++) {
            var cur = codePoints[c]
            if (cur < n) delta++
            if (cur === n) {
                var q = delta
                for (var kk = PUNY_BASE; ; kk += PUNY_BASE) {
                    var t = kk <= bias ? PUNY_TMIN : (kk >= bias + PUNY_TMAX ? PUNY_TMAX : kk - bias)
                    if (q < t) break
                    output.push(String.fromCharCode(punyDigitToBasic(t + ((q - t) % (PUNY_BASE - t)))))
                    q = Math.floor((q - t) / (PUNY_BASE - t))
                }
                output.push(String.fromCharCode(punyDigitToBasic(q)))
                bias = punyAdapt(delta, h + 1, h === basicCount)
                delta = 0
                h++
            }
        }
        delta++
        n++
    }
    return output.join("")
}

function punyDecodeLabel(input) {
    var output = []
    var delim = input.lastIndexOf("-")
    var basicLen = delim > 0 ? delim : 0
    for (var j = 0; j < basicLen; j++) {
        if (input.charCodeAt(j) >= 0x80) throw new Error("Non-ASCII character in Punycode input")
        output.push(input.charCodeAt(j))
    }
    var n = PUNY_INITIAL_N
    var i = 0
    var bias = PUNY_INITIAL_BIAS
    var idx = basicLen > 0 ? basicLen + 1 : 0
    while (idx < input.length) {
        var oldi = i
        var w = 1
        for (var k = PUNY_BASE; ; k += PUNY_BASE) {
            if (idx >= input.length) throw new Error("Truncated Punycode input")
            var digit = punyBasicToDigit(input.charCodeAt(idx++))
            if (digit >= PUNY_BASE) throw new Error("Invalid Punycode character")
            i += digit * w
            var t = k <= bias ? PUNY_TMIN : (k >= bias + PUNY_TMAX ? PUNY_TMAX : k - bias)
            if (digit < t) break
            w *= (PUNY_BASE - t)
        }
        var outLen = output.length + 1
        bias = punyAdapt(i - oldi, outLen, oldi === 0)
        n += Math.floor(i / outLen)
        i %= outLen
        output.splice(i++, 0, n)
    }
    var res = ""
    for (var m = 0; m < output.length; m++) res += String.fromCodePoint(output[m])
    return res
}

function punycodeEncode(str) {
    var labels = str.trim().split(".")
    var out = []
    for (var i = 0; i < labels.length; i++) {
        var lbl = labels[i]
        if (/[^\x00-\x7f]/.test(lbl)) {
            out.push("xn--" + punyEncodeLabel(lbl.toLowerCase()))
        } else {
            out.push(lbl)
        }
    }
    return out.join(".")
}

function punycodeDecode(str) {
    var labels = str.trim().split(".")
    var out = []
    for (var i = 0; i < labels.length; i++) {
        var lbl = labels[i]
        if (/^xn--/i.test(lbl)) {
            out.push(punyDecodeLabel(lbl.slice(4)))
        } else {
            out.push(lbl)
        }
    }
    return out.join(".")
}

function sortJsonKeys(val) {
    if (Array.isArray(val)) return val.map(sortJsonKeys)
    if (val !== null && typeof val === "object") {
        var keys = Object.keys(val).sort()
        var out = {}
        for (var i = 0; i < keys.length; i++) {
            out[keys[i]] = sortJsonKeys(val[keys[i]])
        }
        return out
    }
    return val
}

function jsonFormat(str, pretty, opts) {
    if (opts && opts.mode === "string") {
        if (pretty) return JSON.stringify(str)
        var unquoted = JSON.parse(str)
        if (typeof unquoted !== "string") throw new Error("Enter a JSON string enclosed in double quotes.")
        return unquoted
    }
    var parsed = JSON.parse(str)
    if (opts && opts.sortKeys) parsed = sortJsonKeys(parsed)
    var indent = (opts && opts.indent === "4") ? 4 : 2
    return pretty ? JSON.stringify(parsed, null, indent) : JSON.stringify(parsed)
}

// ============================================================================
// Classical Ciphers
// ============================================================================

function caesarShift(str, shift) {
    var s = ((shift % 26) + 26) % 26
    var out = ""
    for (var i = 0; i < str.length; i++) {
        var c = str.charCodeAt(i)
        if (c >= 65 && c <= 90) {
            out += String.fromCharCode(65 + ((c - 65 + s) % 26))
        } else if (c >= 97 && c <= 122) {
            out += String.fromCharCode(97 + ((c - 97 + s) % 26))
        } else {
            out += str[i]
        }
    }
    return out
}

function rot13Transform(str) {
    return caesarShift(str, 13)
}

function rot47Transform(str) {
    var out = ""
    for (var i = 0; i < str.length; i++) {
        var c = str.charCodeAt(i)
        if (c >= 33 && c <= 126) {
            out += String.fromCharCode(33 + ((c - 33 + 47) % 94))
        } else {
            out += str[i]
        }
    }
    return out
}

function caesarEncode(str, opts) {
    var shift = parseInt(opts && opts.shift !== undefined ? opts.shift : 3, 10)
    if (isNaN(shift)) shift = 3
    return caesarShift(str, shift)
}

function caesarDecode(str, opts) {
    if (opts && opts.bruteForce) {
        var lines = []
        for (var s = 1; s <= 25; s++) {
            var label = s < 10 ? "0" + s : String(s)
            lines.push("ROT-" + label + ": " + caesarShift(str, -s))
        }
        return lines.join("\n")
    }
    var shift = parseInt(opts && opts.shift !== undefined ? opts.shift : 3, 10)
    if (isNaN(shift)) shift = 3
    return caesarShift(str, -shift)
}

function atbashTransform(str) {
    var out = ""
    for (var i = 0; i < str.length; i++) {
        var c = str.charCodeAt(i)
        if (c >= 65 && c <= 90) out += String.fromCharCode(90 - (c - 65))
        else if (c >= 97 && c <= 122) out += String.fromCharCode(122 - (c - 97))
        else out += str[i]
    }
    return out
}

function vigenereTransform(str, key, decode) {
    var cleanKey = (key || "").replace(/[^a-zA-Z]/g, "").toUpperCase()
    if (cleanKey.length === 0) throw new Error("Vigenere key must contain at least one letter (A-Z)")
    var out = ""
    var ki = 0
    for (var i = 0; i < str.length; i++) {
        var c = str.charCodeAt(i)
        if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) {
            var kShift = cleanKey.charCodeAt(ki % cleanKey.length) - 65
            if (decode) kShift = (26 - kShift) % 26
            var base = c >= 97 ? 97 : 65
            out += String.fromCharCode(base + ((c - base + kShift) % 26))
            ki++
        } else {
            out += str[i]
        }
    }
    return out
}

// --- Additional Classical Ciphers (merged from Encoding Lab v1.1.3) ---

var UPPER_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"

function cipherLettersOnly(raw, fieldName) {
    var value = String(raw || "").trim().toUpperCase()
    if (!value || /[^A-Z]/.test(value)) {
        throw new Error("Enter A-Z letters for " + fieldName + ".")
    }
    return value
}

function cipherIntRange(raw, fieldName, minV, maxV) {
    var n = parseInt(raw, 10)
    if (isNaN(n) || String(raw).trim() === "" || !/^-?\d+$/.test(String(raw).trim())) {
        throw new Error("Enter a whole number for " + fieldName + ".")
    }
    if (n < minV || n > maxV) {
        throw new Error(fieldName + " must be between " + minV + " and " + maxV + ".")
    }
    return n
}

function cipherSubstitute(text, fn) {
    var out = ""
    var idx = 0
    for (var i = 0; i < text.length; i++) {
        var c = text.charCodeAt(i)
        if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) {
            var isUpper = c >= 65 && c <= 90
            var val = isUpper ? (c - 65) : (c - 97)
            var mapped = ((fn(val, idx) % 26) + 26) % 26
            out += String.fromCharCode((isUpper ? 65 : 97) + mapped)
            idx++
        } else {
            out += text[i]
        }
    }
    return out
}

function cipherPermute(text, order, decrypt) {
    if (!decrypt) {
        var out = ""
        for (var i = 0; i < order.length; i++) out += text[order[i]]
        return out
    }
    var arr = new Array(text.length)
    for (var j = 0; j < order.length; j++) arr[order[j]] = text[j]
    return arr.join("")
}

function gcdInt(a, b) {
    a = Math.abs(a); b = Math.abs(b)
    while (b !== 0) { var t = a % b; a = b; b = t }
    return a
}

function baconianEncode(text) {
    var out = []
    for (var i = 0; i < text.length; i++) {
        var cp = text.codePointAt(i)
        if (cp > 0xffff) i++
        if ((cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122)) {
            var isUpper = cp >= 65 && cp <= 90
            var idx = isUpper ? (cp - 65) : (cp - 97)
            var bits = idx.toString(2)
            while (bits.length < 5) bits = "0" + bits
            var grp = bits.replace(/0/g, "A").replace(/1/g, "B")
            out.push(isUpper ? grp : grp.toLowerCase())
        } else {
            var h = cp.toString(16).toUpperCase()
            while (h.length < 4) h = "0" + h
            out.push("U+" + h)
        }
    }
    return out.join(" ")
}

function baconianDecode(text) {
    var trimmed = text.trim()
    if (trimmed.length === 0) return ""
    var tokens = trimmed.split(/\s+/)
    var out = ""
    for (var i = 0; i < tokens.length; i++) {
        var tok = tokens[i]
        if (/^U\+[0-9a-fA-F]{1,6}$/i.test(tok)) {
            var cp = parseInt(tok.slice(2), 16)
            if (cp > 0x10ffff) throw new Error("Code point out of range: " + tok)
            out += String.fromCodePoint(cp)
        } else if (tok.length === 5 && (/^[AB]{5}$/.test(tok) || /^[ab]{5}$/.test(tok))) {
            var isUpper = tok === tok.toUpperCase()
            var bits = tok.toUpperCase().replace(/A/g, "0").replace(/B/g, "1")
            var idx = parseInt(bits, 2)
            if (idx >= 26) throw new Error("Baconian letter groups range from AAAAA to BBAAB.")
            out += String.fromCharCode((isUpper ? 65 : 97) + idx)
        } else {
            throw new Error("Use space-separated five-letter A/B groups or U+ escapes.")
        }
    }
    return out
}

function railFenceTransform(text, opts, decrypt) {
    var rails = cipherIntRange(opts && opts.rails !== undefined ? opts.rails : 3, "Rails", 2, 100)
    var maxOff = 2 * rails - 3
    var offset = cipherIntRange(opts && opts.offset !== undefined ? opts.offset : 0, "Offset", 0, maxOff)
    if (text.length <= 1) return text
    var period = 2 * (rails - 1)
    var indices = []
    for (var i = 0; i < text.length; i++) indices.push(i)
    indices.sort(function(a, b) {
        var ra = (a + offset) % period
        var rb = (b + offset) % period
        var ka = Math.min(ra, period - ra)
        var kb = Math.min(rb, period - rb)
        return (ka - kb) || (a - b)
    })
    return cipherPermute(text, indices, decrypt)
}

function monoalphabeticTransform(text, opts, decrypt) {
    var alphabet = cipherLettersOnly(opts && opts.alphabet !== undefined ? opts.alphabet : "QWERTYUIOPASDFGHJKLZXCVBNM", "Alphabet")
    var seen = {}
    for (var i = 0; i < alphabet.length; i++) seen[alphabet[i]] = true
    if (alphabet.length !== 26 || Object.keys(seen).length !== 26) {
        throw new Error("The substitution alphabet must contain each A-Z letter once.")
    }
    var mapping = []
    for (var j = 0; j < 26; j++) {
        mapping[j] = decrypt ? alphabet.indexOf(UPPER_ALPHABET[j]) : UPPER_ALPHABET.indexOf(alphabet[j])
    }
    return cipherSubstitute(text, function(val) { return mapping[val] })
}

function affineTransform(text, opts, decrypt) {
    var a = cipherIntRange(opts && opts.multiplier !== undefined ? opts.multiplier : 5, "Multiplier", 1, 25)
    var b = cipherIntRange(opts && opts.offset !== undefined ? opts.offset : 8, "Offset", 0, 25)
    if (gcdInt(a, 26) !== 1) throw new Error("The multiplier must be coprime with 26 (1,3,5,7,9,11,15,17,19,21,23,25).")
    if (decrypt) {
        var inv = 1
        for (var k = 1; k < 26; k++) {
            if ((a * k) % 26 === 1) { inv = k; break }
        }
        return cipherSubstitute(text, function(val) { return inv * (val - b) })
    }
    return cipherSubstitute(text, function(val) { return a * val + b })
}

function gronsfeldTransform(text, opts, decrypt) {
    var digits = String(opts && opts.key !== undefined ? opts.key : "31415").trim()
    if (!digits || /[^0-9]/.test(digits)) throw new Error("Enter digits 0-9 for the Gronsfeld key.")
    var key = []
    for (var i = 0; i < digits.length; i++) key.push(digits.charCodeAt(i) - 48)
    return cipherSubstitute(text, function(val, idx) {
        var shift = key[idx % key.length]
        return decrypt ? (val - shift) : (val + shift)
    })
}

function beaufortTransform(text, opts) {
    var kStr = cipherLettersOnly(opts && opts.key !== undefined ? opts.key : "FORTIFICATION", "Key")
    var key = []
    for (var i = 0; i < kStr.length; i++) key.push(kStr.charCodeAt(i) - 65)
    return cipherSubstitute(text, function(val, idx) {
        return key[idx % key.length] - val
    })
}

function autokeyTransform(text, opts, decrypt) {
    var kStr = cipherLettersOnly(opts && opts.key !== undefined ? opts.key : "QUEENLY", "Key")
    var key = []
    for (var i = 0; i < kStr.length; i++) key.push(kStr.charCodeAt(i) - 65)
    return cipherSubstitute(text, function(val, idx) {
        var shift = key[idx]
        var res = (((decrypt ? (val - shift) : (val + shift)) % 26) + 26) % 26
        key.push(decrypt ? res : val)
        return res
    })
}

function columnarTransform(text, opts, decrypt) {
    var key = cipherLettersOnly(opts && opts.key !== undefined ? opts.key : "ZEBRAS", "Key")
    if (text.length === 0) return ""
    var cols = []
    for (var c = 0; c < key.length; c++) cols.push(c)
    cols.sort(function(a, b) {
        return (key.charCodeAt(a) - key.charCodeAt(b)) || (a - b)
    })
    var order = []
    for (var ci = 0; ci < cols.length; ci++) {
        for (var pos = cols[ci]; pos < text.length; pos += key.length) {
            order.push(pos)
        }
    }
    return cipherPermute(text, order, decrypt)
}

function buildPolybius(text, keyRaw) {
    var key = cipherLettersOnly(keyRaw, "Key").replace(/J/g, "I")
    var full = key + UPPER_ALPHABET.replace("J", "")
    var square = ""
    for (var i = 0; i < full.length; i++) {
        if (square.indexOf(full[i]) < 0) square += full[i]
    }
    var msg = text.replace(/[^a-zA-Z]/g, "").toUpperCase().replace(/J/g, "I")
    return { square: square, message: msg }
}

function bifidTransform(text, opts, decrypt) {
    var poly = buildPolybius(text, opts && opts.key !== undefined ? opts.key : "FORTIFICATION")
    var period = cipherIntRange(opts && opts.period !== undefined ? opts.period : 5, "Period", 1, 10000)
    var square = poly.square
    var message = poly.message
    if (message.length === 0) return ""
    var out = ""
    for (var start = 0; start < message.length; start += period) {
        var block = message.slice(start, start + period)
        var rows = []
        var cols = []
        for (var i = 0; i < block.length; i++) {
            var pos = square.indexOf(block[i])
            rows.push(Math.floor(pos / 5))
            cols.push(pos % 5)
        }
        var stream = []
        if (decrypt) {
            for (var d = 0; d < block.length; d++) {
                stream.push(rows[d], cols[d])
            }
            for (var k = 0; k < block.length; k++) {
                out += square[stream[k] * 5 + stream[block.length + k]]
            }
        } else {
            for (var r = 0; r < rows.length; r++) stream.push(rows[r])
            for (var c = 0; c < cols.length; c++) stream.push(cols[c])
            for (var p = 0; p < stream.length; p += 2) {
                out += square[stream[p] * 5 + stream[p + 1]]
            }
        }
    }
    return out
}

function playfairTransform(text, opts, decrypt) {
    var filler = String(opts && opts.filler !== undefined ? opts.filler : "X").toUpperCase()
    if (filler !== "X" && filler !== "Q" && filler !== "Z") {
        throw new Error("Choose X, Q, or Z as the filler.")
    }
    var poly = buildPolybius(text, opts && opts.key !== undefined ? opts.key : "PLAYFAIR")
    var square = poly.square
    var message = poly.message
    if (message.length === 0) return ""
    var pairs = []
    if (decrypt) {
        if (message.length % 2 !== 0) {
            throw new Error("Playfair ciphertext must contain an even number of letters.")
        }
        for (var i = 0; i < message.length; i += 2) {
            pairs.push([message[i], message[i + 1]])
        }
    } else {
        var idx = 0
        while (idx < message.length) {
            var first = message[idx]
            var second = (idx + 1 < message.length) ? message[idx + 1] : ""
            idx++
            if (second && second !== first) {
                idx++
            } else {
                second = filler
                if (second === first) second = first !== "Q" ? "Q" : "X"
            }
            pairs.push([first, second])
        }
    }
    var out = ""
    var step = decrypt ? -1 : 1
    for (var p = 0; p < pairs.length; p++) {
        var posA = square.indexOf(pairs[p][0])
        var posB = square.indexOf(pairs[p][1])
        var rowA = Math.floor(posA / 5), colA = posA % 5
        var rowB = Math.floor(posB / 5), colB = posB % 5
        if (rowA === rowB) {
            colA = (colA + step + 5) % 5
            colB = (colB + step + 5) % 5
        } else if (colA === colB) {
            rowA = (rowA + step + 5) % 5
            rowB = (rowB + step + 5) % 5
        } else {
            var tmp = colA; colA = colB; colB = tmp
        }
        out += square[rowA * 5 + colA] + square[rowB * 5 + colB]
    }
    return out
}

var MORSE_TABLE = {
    "A": ".-", "B": "-...", "C": "-.-.", "D": "-..", "E": ".", "F": "..-.",
    "G": "--.", "H": "....", "I": "..", "J": ".---", "K": "-.-", "L": ".-..",
    "M": "--", "N": "-.", "O": "---", "P": ".--.", "Q": "--.-", "R": ".-.",
    "S": "...", "T": "-", "U": "..-", "V": "...-", "W": ".--", "X": "-..-",
    "Y": "-.--", "Z": "--..",
    "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-",
    "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
    ".": ".-.-.-", ",": "--..--", "?": "..--..", "'": ".----.", "!": "-.-.--",
    "/": "-..-.", "(": "-.--.", ")": "-.--.-", "&": ".-...", ":": "---...",
    ";": "-.-.-.", "=": "-...-", "+": ".-.-.", "-": "-....-", "_": "..--.-",
    "\"": ".-..-.", "$": "...-..-", "@": ".--.-."
}
var MORSE_REV = {}
for (var mk in MORSE_TABLE) {
    if (MORSE_TABLE.hasOwnProperty(mk)) MORSE_REV[MORSE_TABLE[mk]] = mk
}

function morseEncode(str) {
    var words = str.trim().toUpperCase().split(/\s+/)
    if (words.length === 1 && words[0] === "") return ""
    var encodedWords = []
    for (var w = 0; w < words.length; w++) {
        var letters = []
        for (var i = 0; i < words[w].length; i++) {
            var ch = words[w][i]
            var code = MORSE_TABLE[ch]
            if (!code) throw new Error("Unsupported Morse character '" + ch + "'")
            letters.push(code)
        }
        encodedWords.push(letters.join(" "))
    }
    return encodedWords.join(" / ")
}

function morseDecode(str) {
    var trimmed = str.trim()
    if (trimmed.length === 0) return ""
    var words = trimmed.split(/\s*\/\s*|\s{3,}/)
    var outWords = []
    for (var w = 0; w < words.length; w++) {
        var tokens = words[w].trim().split(/\s+/)
        var word = ""
        for (var i = 0; i < tokens.length; i++) {
            if (tokens[i] === "") continue
            var ch = MORSE_REV[tokens[i]]
            if (!ch) throw new Error("Unknown Morse sequence '" + tokens[i] + "'")
            word += ch
        }
        outWords.push(word)
    }
    return outWords.join(" ")
}

// ============================================================================
// Bitwise & Pure-JS Cryptographic Hashes / Checksums
// ============================================================================

function xorTransform(str, opts) {
    var keyStr = (opts && opts.key !== undefined) ? String(opts.key) : "42"
    var keyFmt = (opts && opts.keyFormat) || "text"
    var ioFmt = (opts && opts.ioFormat) || "text-to-hex"

    var keyBytes = keyFmt === "hex" ? hexToBytes(keyStr) : stringToUtf8Bytes(keyStr)
    if (keyBytes.length === 0) throw new Error("XOR key cannot be empty")

    var inBytes = (ioFmt === "hex-to-text" || ioFmt === "hex-to-hex")
        ? hexToBytes(str)
        : stringToUtf8Bytes(str)

    var outBytes = []
    for (var i = 0; i < inBytes.length; i++) {
        outBytes.push((inBytes[i] ^ keyBytes[i % keyBytes.length]) & 0xff)
    }

    if (ioFmt === "text-to-hex" || ioFmt === "hex-to-hex") {
        return bytesToHex(outBytes, " ", false)
    }
    return utf8BytesToString(outBytes, false)
}

function hexWord32(n) {
    var h = (n >>> 0).toString(16)
    while (h.length < 8) h = "0" + h
    return h
}

// CRC32 (IEEE 802.3)
var CRC32_TABLE = (function() {
    var tbl = []
    for (var n = 0; n < 256; n++) {
        var c = n
        for (var k = 0; k < 8; k++) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
        }
        tbl[n] = c >>> 0
    }
    return tbl
})()

function crc32Bytes(bytes) {
    var crc = 0xffffffff
    for (var i = 0; i < bytes.length; i++) {
        crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
    }
    return hexWord32((crc ^ 0xffffffff) >>> 0)
}

// MD5 (RFC 1321)
var MD5_S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
]
var MD5_K = (function() {
    var k = []
    for (var i = 0; i < 64; i++) {
        k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0
    }
    return k
})()

function md5Bytes(bytes) {
    var msg = bytes.slice()
    var bitLen = bytes.length * 8
    msg.push(0x80)
    while (msg.length % 64 !== 56) msg.push(0)
    var loBits = bitLen >>> 0
    var hiBits = Math.floor(bitLen / 4294967296) >>> 0
    for (var b = 0; b < 4; b++) msg.push((loBits >>> (8 * b)) & 0xff)
    for (var b2 = 0; b2 < 4; b2++) msg.push((hiBits >>> (8 * b2)) & 0xff)

    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476
    for (var off = 0; off < msg.length; off += 64) {
        var M = []
        for (var j = 0; j < 16; j++) {
            var p = off + j * 4
            M[j] = (msg[p] | (msg[p + 1] << 8) | (msg[p + 2] << 16) | (msg[p + 3] << 24)) >>> 0
        }
        var A = a0, B = b0, C = c0, D = d0
        for (var i = 0; i < 64; i++) {
            var F, g
            if (i < 16) { F = (B & C) | ((~B) & D); g = i }
            else if (i < 32) { F = (D & B) | ((~D) & C); g = (5 * i + 1) % 16 }
            else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16 }
            else { F = C ^ (B | (~D)); g = (7 * i) % 16 }
            F = (F + A + MD5_K[i] + M[g]) >>> 0
            A = D
            D = C
            C = B
            var s = MD5_S[i]
            B = (B + (((F << s) | (F >>> (32 - s))) >>> 0)) >>> 0
        }
        a0 = (a0 + A) >>> 0
        b0 = (b0 + B) >>> 0
        c0 = (c0 + C) >>> 0
        d0 = (d0 + D) >>> 0
    }
    function leHex(w) {
        return bytesToHex([w & 0xff, (w >>> 8) & 0xff, (w >>> 16) & 0xff, (w >>> 24) & 0xff], "", false)
    }
    return leHex(a0) + leHex(b0) + leHex(c0) + leHex(d0)
}

// SHA-1 (FIPS 180-4)
function sha1Bytes(bytes) {
    var msg = bytes.slice()
    var bitLen = bytes.length * 8
    msg.push(0x80)
    while (msg.length % 64 !== 56) msg.push(0)
    var hiBits = Math.floor(bitLen / 4294967296) >>> 0
    var loBits = bitLen >>> 0
    msg.push((hiBits >>> 24) & 0xff, (hiBits >>> 16) & 0xff, (hiBits >>> 8) & 0xff, hiBits & 0xff)
    msg.push((loBits >>> 24) & 0xff, (loBits >>> 16) & 0xff, (loBits >>> 8) & 0xff, loBits & 0xff)

    var h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0
    var w = new Array(80)
    for (var off = 0; off < msg.length; off += 64) {
        for (var i = 0; i < 16; i++) {
            var p = off + i * 4
            w[i] = ((msg[p] << 24) | (msg[p + 1] << 16) | (msg[p + 2] << 8) | msg[p + 3]) >>> 0
        }
        for (var j = 16; j < 80; j++) {
            var x = w[j - 3] ^ w[j - 8] ^ w[j - 14] ^ w[j - 16]
            w[j] = ((x << 1) | (x >>> 31)) >>> 0
        }
        var a = h0, b = h1, c = h2, d = h3, e = h4
        for (var t = 0; t < 80; t++) {
            var f, k
            if (t < 20) { f = (b & c) | ((~b) & d); k = 0x5a827999 }
            else if (t < 40) { f = b ^ c ^ d; k = 0x6ed9eba1 }
            else if (t < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc }
            else { f = b ^ c ^ d; k = 0xca62c1d6 }
            var temp = ((((a << 5) | (a >>> 27)) >>> 0) + f + e + k + w[t]) >>> 0
            e = d; d = c; c = ((b << 30) | (b >>> 2)) >>> 0; b = a; a = temp
        }
        h0 = (h0 + a) >>> 0
        h1 = (h1 + b) >>> 0
        h2 = (h2 + c) >>> 0
        h3 = (h3 + d) >>> 0
        h4 = (h4 + e) >>> 0
    }
    return hexWord32(h0) + hexWord32(h1) + hexWord32(h2) + hexWord32(h3) + hexWord32(h4)
}

// SHA-256 (FIPS 180-4)
var SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]

function sha256Bytes(bytes) {
    var msg = bytes.slice()
    var bitLen = bytes.length * 8
    msg.push(0x80)
    while (msg.length % 64 !== 56) msg.push(0)
    var hiBits = Math.floor(bitLen / 4294967296) >>> 0
    var loBits = bitLen >>> 0
    msg.push((hiBits >>> 24) & 0xff, (hiBits >>> 16) & 0xff, (hiBits >>> 8) & 0xff, hiBits & 0xff)
    msg.push((loBits >>> 24) & 0xff, (loBits >>> 16) & 0xff, (loBits >>> 8) & 0xff, loBits & 0xff)

    var H = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ]
    var w = new Array(64)
    for (var off = 0; off < msg.length; off += 64) {
        for (var i = 0; i < 16; i++) {
            var p = off + i * 4
            w[i] = ((msg[p] << 24) | (msg[p + 1] << 16) | (msg[p + 2] << 8) | msg[p + 3]) >>> 0
        }
        for (var j = 16; j < 64; j++) {
            var x0 = w[j - 15], x1 = w[j - 2]
            var s0 = ((x0 >>> 7) | (x0 << 25)) ^ ((x0 >>> 18) | (x0 << 14)) ^ (x0 >>> 3)
            var s1 = ((x1 >>> 17) | (x1 << 15)) ^ ((x1 >>> 19) | (x1 << 13)) ^ (x1 >>> 10)
            w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0
        }
        var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7]
        for (var t = 0; t < 64; t++) {
            var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
            var ch = (e & f) ^ ((~e) & g)
            var temp1 = (h + S1 + ch + SHA256_K[t] + w[t]) >>> 0
            var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
            var maj = (a & b) ^ (a & c) ^ (b & c)
            var temp2 = (S0 + maj) >>> 0
            h = g; g = f; f = e; e = (d + temp1) >>> 0
            d = c; c = b; b = a; a = (temp1 + temp2) >>> 0
        }
        H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0
        H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0
        H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0
        H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0
    }
    return H.map(hexWord32).join("")
}

// SHA-512 (FIPS 180-4, pure 32-bit pair arithmetic)
var SHA512_K = [
    [0x428a2f98, 0xd728ae22], [0x71374491, 0x23ef65cd], [0xb5c0fbcf, 0xec4d3b2f], [0xe9b5dba5, 0x8189dbbc],
    [0x3956c25b, 0xf348b538], [0x59f111f1, 0xb605d019], [0x923f82a4, 0xaf194f9b], [0xab1c5ed5, 0xda6d8118],
    [0xd807aa98, 0xa3030242], [0x12835b01, 0x45706fbe], [0x243185be, 0x4ee4b28c], [0x550c7dc3, 0xd5ffb4e2],
    [0x72be5d74, 0xf27b896f], [0x80deb1fe, 0x3b1696b1], [0x9bdc06a7, 0x25c71235], [0xc19bf174, 0xcf692694],
    [0xe49b69c1, 0x9ef14ad2], [0xefbe4786, 0x384f25e3], [0x0fc19dc6, 0x8b8cd5b5], [0x240ca1cc, 0x77ac9c65],
    [0x2de92c6f, 0x592b0275], [0x4a7484aa, 0x6ea6e483], [0x5cb0a9dc, 0xbd41fbd4], [0x76f988da, 0x831153b5],
    [0x983e5152, 0xee66dfab], [0xa831c66d, 0x2db43210], [0xb00327c8, 0x98fb213f], [0xbf597fc7, 0xbeef0ee4],
    [0xc6e00bf3, 0x3da88fc2], [0xd5a79147, 0x930aa725], [0x06ca6351, 0xe003826f], [0x14292967, 0x0a0e6e70],
    [0x27b70a85, 0x46d22ffc], [0x2e1b2138, 0x5c26c926], [0x4d2c6dfc, 0x5ac42aed], [0x53380d13, 0x9d95b3df],
    [0x650a7354, 0x8baf63de], [0x766a0abb, 0x3c77b2a8], [0x81c2c92e, 0x47edaee6], [0x92722c85, 0x1482353b],
    [0xa2bfe8a1, 0x4cf10364], [0xa81a664b, 0xbc423001], [0xc24b8b70, 0xd0f89791], [0xc76c51a3, 0x0654be30],
    [0xd192e819, 0xd6ef5218], [0xd6990624, 0x5565a910], [0xf40e3585, 0x5771202a], [0x106aa070, 0x32bbd1b8],
    [0x19a4c116, 0xb8d2d0c8], [0x1e376c08, 0x5141ab53], [0x2748774c, 0xdf8eeb99], [0x34b0bcb5, 0xe19b48a8],
    [0x391c0cb3, 0xc5c95a63], [0x4ed8aa4a, 0xe3418acb], [0x5b9cca4f, 0x7763e373], [0x682e6ff3, 0xd6b2b8a3],
    [0x748f82ee, 0x5defb2fc], [0x78a5636f, 0x43172f60], [0x84c87814, 0xa1f0ab72], [0x8cc70208, 0x1a6439ec],
    [0x90befffa, 0x23631e28], [0xa4506ceb, 0xde82bde9], [0xbef9a3f7, 0xb2c67915], [0xc67178f2, 0xe372532b],
    [0xca273ece, 0xea26619c], [0xd186b8c7, 0x21c0c207], [0xeada7dd6, 0xcde0eb1e], [0xf57d4f7f, 0xee6ed178],
    [0x06f067aa, 0x72176fba], [0x0a637dc5, 0xa2c898a6], [0x113f9804, 0xbef90dae], [0x1b710b35, 0x131c471b],
    [0x28db77f5, 0x23047d84], [0x32caab7b, 0x40c72493], [0x3c9ebe0a, 0x15c9bebc], [0x431d67c4, 0x9c100d4c],
    [0x4cc5d4be, 0xcb3e42b6], [0x597f299c, 0xfc657e2a], [0x5fcb6fab, 0x3ad6faec], [0x6c44198c, 0x4a475817]
]

function add64(a, b) {
    var lo = (a[1] + b[1]) >>> 0
    var carry = lo < (a[1] >>> 0) ? 1 : 0
    var hi = (a[0] + b[0] + carry) >>> 0
    return [hi, lo]
}

function rotr64(x, n) {
    var hi = x[0] >>> 0, lo = x[1] >>> 0
    if (n < 32) {
        return [((hi >>> n) | (lo << (32 - n))) >>> 0, ((lo >>> n) | (hi << (32 - n))) >>> 0]
    }
    var m = n - 32
    return [((lo >>> m) | (hi << (32 - m))) >>> 0, ((hi >>> m) | (lo << (32 - m))) >>> 0]
}

function shr64(x, n) {
    var hi = x[0] >>> 0, lo = x[1] >>> 0
    return [hi >>> n, ((lo >>> n) | (hi << (32 - n))) >>> 0]
}

function xor64(a, b) {
    return [(a[0] ^ b[0]) >>> 0, (a[1] ^ b[1]) >>> 0]
}

function sha512Bytes(bytes) {
    var msg = bytes.slice()
    var bitLen = bytes.length * 8
    msg.push(0x80)
    while (msg.length % 128 !== 112) msg.push(0)
    for (var z = 0; z < 8; z++) msg.push(0)
    var hiBits = Math.floor(bitLen / 4294967296) >>> 0
    var loBits = bitLen >>> 0
    msg.push((hiBits >>> 24) & 0xff, (hiBits >>> 16) & 0xff, (hiBits >>> 8) & 0xff, hiBits & 0xff)
    msg.push((loBits >>> 24) & 0xff, (loBits >>> 16) & 0xff, (loBits >>> 8) & 0xff, loBits & 0xff)

    var H = [
        [0x6a09e667, 0xf3bcc908], [0xbb67ae85, 0x84caa73b],
        [0x3c6ef372, 0xfe94f82b], [0xa54ff53a, 0x5f1d36f1],
        [0x510e527f, 0xade682d1], [0x9b05688c, 0x2b3e6c1f],
        [0x1f83d9ab, 0xfb41bd6b], [0x5be0cd19, 0x137e2179]
    ]
    var w = new Array(80)
    for (var off = 0; off < msg.length; off += 128) {
        for (var i = 0; i < 16; i++) {
            var p = off + i * 8
            var hi = ((msg[p] << 24) | (msg[p + 1] << 16) | (msg[p + 2] << 8) | msg[p + 3]) >>> 0
            var lo = ((msg[p + 4] << 24) | (msg[p + 5] << 16) | (msg[p + 6] << 8) | msg[p + 7]) >>> 0
            w[i] = [hi, lo]
        }
        for (var j = 16; j < 80; j++) {
            var s0 = xor64(xor64(rotr64(w[j - 15], 1), rotr64(w[j - 15], 8)), shr64(w[j - 15], 7))
            var s1 = xor64(xor64(rotr64(w[j - 2], 19), rotr64(w[j - 2], 61)), shr64(w[j - 2], 6))
            w[j] = add64(add64(w[j - 16], s0), add64(w[j - 7], s1))
        }
        var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7]
        for (var t = 0; t < 80; t++) {
            var S1 = xor64(xor64(rotr64(e, 14), rotr64(e, 18)), rotr64(e, 41))
            var ch = [((e[0] & f[0]) ^ ((~e[0]) & g[0])) >>> 0, ((e[1] & f[1]) ^ ((~e[1]) & g[1])) >>> 0]
            var temp1 = add64(add64(add64(h, S1), ch), add64(SHA512_K[t], w[t]))
            var S0 = xor64(xor64(rotr64(a, 28), rotr64(a, 34)), rotr64(a, 39))
            var maj = [
                ((a[0] & b[0]) ^ (a[0] & c[0]) ^ (b[0] & c[0])) >>> 0,
                ((a[1] & b[1]) ^ (a[1] & c[1]) ^ (b[1] & c[1])) >>> 0
            ]
            var temp2 = add64(S0, maj)
            h = g; g = f; f = e; e = add64(d, temp1)
            d = c; c = b; b = a; a = add64(temp1, temp2)
        }
        H[0] = add64(H[0], a); H[1] = add64(H[1], b)
        H[2] = add64(H[2], c); H[3] = add64(H[3], d)
        H[4] = add64(H[4], e); H[5] = add64(H[5], f)
        H[6] = add64(H[6], g); H[7] = add64(H[7], h)
    }
    var out = ""
    for (var r = 0; r < 8; r++) out += hexWord32(H[r][0]) + hexWord32(H[r][1])
    return out
}

function hashesCompute(str, opts) {
    var algo = (opts && opts.algorithm) || "all"
    var upper = !!(opts && opts.uppercase)
    var bytes = stringToUtf8Bytes(str)
    function fmt(v) { return upper ? v.toUpperCase() : v }

    if (algo === "crc32") return fmt(crc32Bytes(bytes))
    if (algo === "md5") return fmt(md5Bytes(bytes))
    if (algo === "sha1") return fmt(sha1Bytes(bytes))
    if (algo === "sha256") return fmt(sha256Bytes(bytes))
    if (algo === "sha512") return fmt(sha512Bytes(bytes))

    return [
        "CRC32:   " + fmt(crc32Bytes(bytes)),
        "MD5:     " + fmt(md5Bytes(bytes)),
        "SHA-1:   " + fmt(sha1Bytes(bytes)),
        "SHA-256: " + fmt(sha256Bytes(bytes)),
        "SHA-512: " + fmt(sha512Bytes(bytes))
    ].join("\n")
}

// ============================================================================
// Inspectors (JWT & Auto-Detect "Magic")
// ============================================================================

function jwtDecode(token) {
    var parts = token.trim().split(".")
    if (parts.length < 2) throw new Error("JWT must have at least header.payload")
    var headerObj = JSON.parse(base64Decode(parts[0]))
    var payloadObj = JSON.parse(base64Decode(parts[1]))
    var header = JSON.stringify(headerObj, null, 2)
    var payload = JSON.stringify(payloadObj, null, 2)
    var meta = []
    if (payloadObj.exp !== undefined) {
        var expDate = new Date(payloadObj.exp * 1000)
        var expired = expDate.getTime() < Date.now()
        meta.push("exp: " + expDate.toISOString() + (expired ? " (EXPIRED)" : " (valid)"))
    }
    if (payloadObj.iat !== undefined) {
        meta.push("iat: " + new Date(payloadObj.iat * 1000).toISOString())
    }
    if (payloadObj.nbf !== undefined) {
        meta.push("nbf: " + new Date(payloadObj.nbf * 1000).toISOString())
    }
    if (parts.length >= 3 && parts[2].length > 0) {
        try {
            var sigBytes = base64DecodeBytes(parts[2])
            meta.push("sig: " + sigBytes.length + " bytes (alg=" + (headerObj.alg || "unknown") + ")")
        } catch (e) {
            meta.push("sig: present (unparseable base64url)")
        }
    } else {
        meta.push("sig: none (unsigned token)")
    }
    return "// HEADER\n" + header + "\n\n// PAYLOAD\n" + payload + (meta.length ? "\n\n// METADATA\n" + meta.join("\n") : "")
}

function printableRatio(str) {
    if (!str || str.length === 0) return 0
    var ok = 0
    for (var i = 0; i < str.length; i++) {
        var c = str.charCodeAt(i)
        if ((c >= 32 && c <= 126) || c === 9 || c === 10 || c === 13 || (c >= 160 && c !== 0xfffd)) {
            ok++
        }
    }
    return ok / str.length
}

function detectCandidates(input) {
    var s = input.trim()
    if (s.length === 0) return []
    var results = []

    function push(codecId, name, confidence, preview, note, direction) {
        var clip = preview.length > 160 ? preview.slice(0, 160) + "..." : preview
        results.push({
            codecId: codecId,
            name: name,
            confidence: confidence,
            preview: clip,
            note: note || "",
            direction: direction === undefined ? false : direction
        })
    }

    // 1. JWT
    if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]*)?$/.test(s)) {
        try {
            var j = jwtDecode(s)
            push("jwt", "JWT", 99, j.replace(/\n+/g, " "), "Valid header.payload token", true)
        } catch (e) {}
    }

    // 2. JSON
    if ((s[0] === "{" && s[s.length - 1] === "}") || (s[0] === "[" && s[s.length - 1] === "]")) {
        try {
            var parsed = JSON.parse(s)
            push("json", "JSON", 95, JSON.stringify(parsed, null, 2).replace(/\n+/g, " "), "Valid JSON document", true)
        } catch (e) {}
    }

    // 3. Punycode
    if (/(?:^|\.)xn--[a-z0-9-]+/i.test(s)) {
        try {
            var pd = punycodeDecode(s)
            if (pd !== s) push("punycode", "Punycode", 94, pd, "IDNA xn-- domain label")
        } catch (e) {}
    }

    // 4. Binary
    var binClean = s.replace(/0b/gi, "").replace(/[\s,;-]+/g, "")
    if (binClean.length >= 8 && /^[01]+$/.test(binClean) && binClean.length % 8 === 0) {
        try {
            var bd = binaryDecode(s)
            if (printableRatio(bd) >= 0.85) push("binary", "Binary", 93, bd, (binClean.length / 8) + " bytes")
        } catch (e) {}
    }

    // 5. Morse
    if (/^[.\-\/\s]+$/.test(s) && /[.-]/.test(s)) {
        try {
            var md = morseDecode(s)
            if (md.length > 0) push("morse", "Morse Code", 92, md, "International Morse")
        } catch (e) {}
    }

    // 6. Unicode Escape
    if (/\\u[0-9a-fA-F]{4}|\\u\{[0-9a-fA-F]+\}|(?:^|\s)U\+[0-9a-fA-F]{4,6}/i.test(s)) {
        try {
            var ud = unicodeDecode(s)
            if (ud !== s) push("unicode", "Unicode Escape", 90, ud, "Unicode escape sequence")
        } catch (e) {}
    }

    // 7. URL Percent-Encoded
    if (/%[0-9a-fA-F]{2}/.test(s)) {
        try {
            var urld = urlDecode(s)
            if (urld !== s) push("url", "URL", 89, urld, "Percent-encoded string")
        } catch (e) {}
    }

    // 8. HTML Entities
    if (/&(?:#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/i.test(s)) {
        var hd = htmlDecode(s)
        if (hd !== s) push("html", "HTML Entities", 88, hd, "HTML character entities")
    }

    // 9. Quoted-Printable
    if (/=[0-9A-F]{2}/.test(s) && !/%[0-9a-fA-F]{2}/.test(s)) {
        try {
            var qpd = quotedPrintableDecode(s)
            if (qpd !== s && printableRatio(qpd) >= 0.85) push("quotedprintable", "Quoted-Printable", 82, qpd, "MIME =XX escapes")
        } catch (e) {}
    }

    // 10. JS/C Escape
    if (/\\(?:[nrtbfv'"\\0]|x[0-9a-fA-F]{2})/.test(s)) {
        var jsd = jsEscapeDecode(s)
        if (jsd !== s) push("jsescape", "JS / C Escape", 80, jsd, "Backslash escape sequences")
    }

    // 11. Hex
    var hexClean = s.replace(/0x/gi, "").replace(/\\x/gi, "").replace(/[\s:,;-]+/g, "")
    if (hexClean.length >= 4 && hexClean.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(hexClean)) {
        try {
            var hexd = hexDecode(s)
            if (printableRatio(hexd) >= 0.85) push("hex", "Hex", 86, hexd, (hexClean.length / 2) + " bytes")
        } catch (e) {}
    }

    // 12. Base64 / Base64URL
    var b64Clean = s.replace(/\s+/g, "")
    if (b64Clean.length >= 4 && /^[A-Za-z0-9+/_-]+={0,2}$/.test(b64Clean) && b64Clean.length % 4 !== 1) {
        try {
            var b64Bytes = base64DecodeBytes(b64Clean)
            var b64Str = utf8BytesToString(b64Bytes, true)
            if (b64Str.length > 0 && printableRatio(b64Str) >= 0.9) {
                var isUrl = /[-_]/.test(b64Clean) && !/[+/]/.test(b64Clean)
                var hasPad = /=+$/.test(b64Clean)
                var conf = hasPad ? 87 : (b64Clean.length % 4 === 0 ? 78 : 70)
                push(isUrl ? "base64url" : "base64", isUrl ? "Base64URL" : "Base64", conf, b64Str, b64Bytes.length + " decoded bytes")
            }
        } catch (e) {}
    }

    // 13. Base32
    var b32Clean = s.replace(/[\s-]+/g, "")
    if (b32Clean.length >= 8 && /^[A-Z2-7]+=*$/i.test(b32Clean)) {
        try {
            var b32d = base32Decode(b32Clean)
            if (b32d.length > 0 && printableRatio(b32d) >= 0.9) {
                push("base32", "Base32", /=+$/.test(b32Clean) ? 84 : 68, b32d, "RFC 4648 Base32")
            }
        } catch (e) {}
    }

    // 14. Decimal bytes
    if (/^\d{1,3}(?:[\s,;]+\d{1,3}){2,}$/.test(s)) {
        try {
            var decd = decimalDecode(s)
            if (printableRatio(decd) >= 0.85) push("decimal", "Decimal", 76, decd, "Decimal byte sequence")
        } catch (e) {}
    }

    // 15. Octal bytes
    if (/^(?:\\?[0-3][0-7]{2}[\s,;]*){3,}$/.test(s)) {
        try {
            var octd = octalDecode(s)
            if (printableRatio(octd) >= 0.85) push("octal", "Octal", 75, octd, "Octal byte sequence")
        } catch (e) {}
    }

    // 16. Always include a low-priority ROT13 peek if alphabetic
    if (/[a-zA-Z]{3,}/.test(s)) {
        push("rot13", "ROT13", 35, rot13Transform(s), "Alphabetic rotation preview", true)
    }

    results.sort(function(a, b) { return b.confidence - a.confidence })
    return results
}

function magicInspect(input) {
    var list = detectCandidates(input)
    if (list.length === 0) return "No recognizable encoding patterns detected."
    var lines = []
    for (var i = 0; i < list.length; i++) {
        var c = list[i]
        lines.push("[" + c.confidence + "%] " + c.name + (c.note ? " (" + c.note + ")" : ""))
        lines.push("  -> " + c.preview)
    }
    return lines.join("\n")
}

// ============================================================================
// Declarative Codec Registry
// ============================================================================

var CATEGORIES = [
    { id: "all", label: "All" },
    { id: "base", label: "Base & Bytes" },
    { id: "web", label: "Web & Escapes" },
    { id: "ciphers", label: "Ciphers" },
    { id: "aead", label: "Authenticated" },
    { id: "bitwise", label: "Bitwise & Hash" },
    { id: "inspect", label: "Inspect" }
]

var CODECS = [
    // --- Base & Bytes ---
    {
        id: "base64", name: "Base64", category: "base", kind: "bidirectional",
        keywords: "b64 rfc4648 mime",
        options: [
            { key: "variant", label: "Variant", type: "choice", choices: [
                { value: "standard", label: "Standard (+/)" },
                { value: "urlsafe", label: "URL-Safe (-_)" }
            ], defaultValue: "standard" },
            { key: "padding", label: "Padding (=)", type: "bool", defaultValue: true }
        ],
        encode: base64Encode, decode: base64Decode
    },
    {
        id: "base64url", name: "Base64URL", category: "base", kind: "bidirectional",
        keywords: "b64url jwt oauth urlsafe",
        options: [
            { key: "padding", label: "Padding (=)", type: "bool", defaultValue: false }
        ],
        encode: function(s, o) { return base64Encode(s, { variant: "urlsafe", padding: !!(o && o.padding) }) },
        decode: base64Decode
    },
    {
        id: "base32", name: "Base32", category: "base", kind: "bidirectional",
        keywords: "b32 totp rfc4648",
        options: [
            { key: "variant", label: "Alphabet", type: "choice", choices: [
                { value: "rfc4648", label: "RFC 4648" },
                { value: "base32hex", label: "Base32Hex" }
            ], defaultValue: "rfc4648" },
            { key: "padding", label: "Padding (=)", type: "bool", defaultValue: true }
        ],
        encode: base32Encode, decode: base32Decode
    },
    {
        id: "base36", name: "Base36", category: "base", kind: "bidirectional",
        keywords: "b36 alphanumeric radix36",
        options: [
            { key: "mode", label: "Mode", type: "choice", choices: [
                { value: "bytes", label: "UTF-8 Bytes" },
                { value: "integer", label: "Decimal Integer" }
            ], defaultValue: "bytes" },
            { key: "uppercase", label: "Uppercase", type: "bool", defaultValue: false }
        ],
        encode: base36Encode, decode: base36Decode
    },
    {
        id: "base58", name: "Base58", category: "base", kind: "bidirectional",
        keywords: "b58 bitcoin ipfs",
        options: [],
        encode: base58Encode, decode: base58Decode
    },
    {
        id: "base62", name: "Base62", category: "base", kind: "bidirectional",
        keywords: "b62 shorturl alphanumeric",
        options: [
            { key: "mode", label: "Mode", type: "choice", choices: [
                { value: "bytes", label: "UTF-8 Bytes" },
                { value: "integer", label: "Decimal Integer" }
            ], defaultValue: "bytes" }
        ],
        encode: base62Encode, decode: base62Decode
    },
    {
        id: "base85", name: "Base85", category: "base", kind: "bidirectional",
        keywords: "b85 ascii85 adobe rfc1924",
        options: [
            { key: "variant", label: "Variant", type: "choice", choices: [
                { value: "ascii85", label: "ASCII85" },
                { value: "rfc1924", label: "RFC 1924" }
            ], defaultValue: "ascii85" }
        ],
        encode: base85Encode, decode: base85Decode
    },
    {
        id: "hex", name: "Hex", category: "base", kind: "bidirectional",
        keywords: "base16 hexadecimal bytes",
        options: [
            { key: "delimiter", label: "Delimiter", type: "choice", choices: [
                { value: " ", label: "Space" },
                { value: "", label: "None" },
                { value: "\\x", label: "\\x" },
                { value: "0x", label: "0x" },
                { value: ":", label: "Colon" }
            ], defaultValue: " " },
            { key: "uppercase", label: "Uppercase", type: "bool", defaultValue: false }
        ],
        encode: hexEncode, decode: hexDecode
    },
    {
        id: "binary", name: "Binary", category: "base", kind: "bidirectional",
        keywords: "bits base2",
        options: [
            { key: "delimiter", label: "Delimiter", type: "choice", choices: [
                { value: " ", label: "Space" },
                { value: "", label: "None" }
            ], defaultValue: " " }
        ],
        encode: binaryEncode, decode: binaryDecode
    },
    {
        id: "decimal", name: "Decimal", category: "base", kind: "bidirectional",
        keywords: "ascii bytes base10 dec",
        options: [
            { key: "delimiter", label: "Delimiter", type: "choice", choices: [
                { value: " ", label: "Space" },
                { value: ", ", label: "Comma" }
            ], defaultValue: " " }
        ],
        encode: decimalEncode, decode: decimalDecode
    },
    {
        id: "octal", name: "Octal", category: "base", kind: "bidirectional",
        keywords: "base8 oct bytes",
        options: [
            { key: "delimiter", label: "Delimiter", type: "choice", choices: [
                { value: " ", label: "Space" },
                { value: "\\", label: "\\NNN" }
            ], defaultValue: " " }
        ],
        encode: octalEncode, decode: octalDecode
    },

    // --- Web & Escapes ---
    {
        id: "url", name: "URL", category: "web", kind: "bidirectional",
        keywords: "percent uri query form double",
        options: [
            { key: "variant", label: "Mode", type: "choice", choices: [
                { value: "component", label: "Component" },
                { value: "form", label: "Form (+)" },
                { value: "all", label: "All Bytes (%XX)" },
                { value: "double", label: "Double (%25XX)" }
            ], defaultValue: "component" }
        ],
        encode: urlEncode, decode: urlDecode
    },
    {
        id: "html", name: "HTML", category: "web", kind: "bidirectional",
        keywords: "entities xss xml",
        options: [
            { key: "format", label: "Format", type: "choice", choices: [
                { value: "named", label: "Named" },
                { value: "decimal", label: "Decimal (&#N;)" },
                { value: "hex", label: "Hex (&#xH;)" }
            ], defaultValue: "named" }
        ],
        encode: htmlEncode, decode: htmlDecode
    },
    {
        id: "unicode", name: "Unicode", category: "web", kind: "bidirectional",
        keywords: "utf16 codepoint escape \\u",
        options: [
            { key: "format", label: "Format", type: "choice", choices: [
                { value: "js", label: "\\uXXXX" },
                { value: "es6", label: "\\u{X}" },
                { value: "codepoint", label: "U+XXXX" }
            ], defaultValue: "js" },
            { key: "asciiOnly", label: "Keep ASCII", type: "bool", defaultValue: false }
        ],
        encode: unicodeEncode, decode: unicodeDecode
    },
    {
        id: "jsescape", name: "JS / C Escape", category: "web", kind: "bidirectional",
        keywords: "string backslash escape c json",
        options: [],
        encode: jsEscapeEncode, decode: jsEscapeDecode
    },
    {
        id: "quotedprintable", name: "Quoted-Printable", category: "web", kind: "bidirectional",
        keywords: "qp mime email",
        options: [],
        encode: quotedPrintableEncode, decode: quotedPrintableDecode
    },
    {
        id: "punycode", name: "Punycode", category: "web", kind: "bidirectional",
        keywords: "idna domain xn--",
        options: [],
        encode: punycodeEncode, decode: punycodeDecode
    },
    {
        id: "json", name: "JSON", category: "web", kind: "bidirectional",
        encodeLabel: "Pretty", decodeLabel: "Minify",
        keywords: "format beautify minify string quote",
        options: [
            { key: "mode", label: "Mode", type: "choice", choices: [
                { value: "document", label: "Document" },
                { value: "string", label: "JSON String" }
            ], defaultValue: "document" },
            { key: "indent", label: "Indent", type: "choice", choices: [
                { value: "2", label: "2 spaces" },
                { value: "4", label: "4 spaces" }
            ], defaultValue: "2" },
            { key: "sortKeys", label: "Sort Keys", type: "bool", defaultValue: false }
        ],
        encode: function(s, o) { return jsonFormat(s, true, o) },
        decode: function(s, o) { return jsonFormat(s, false, o) }
    },

    // --- Ciphers ---
    {
        id: "rot13", name: "ROT13", category: "ciphers", kind: "self-inverse",
        keywords: "caesar rotate substitution",
        options: [],
        encode: rot13Transform, decode: rot13Transform
    },
    {
        id: "rot47", name: "ROT47", category: "ciphers", kind: "self-inverse",
        keywords: "ascii rotate substitution",
        options: [],
        encode: rot47Transform, decode: rot47Transform
    },
    {
        id: "caesar", name: "Caesar", category: "ciphers", kind: "bidirectional",
        keywords: "rot shift brute force cipher",
        options: [
            { key: "shift", label: "Shift", type: "int", min: 1, max: 25, defaultValue: 3 },
            { key: "bruteForce", label: "Brute-Force (Decode)", type: "bool", defaultValue: false }
        ],
        encode: caesarEncode, decode: caesarDecode
    },
    {
        id: "atbash", name: "Atbash", category: "ciphers", kind: "self-inverse",
        keywords: "mirror alphabet substitution",
        options: [],
        encode: atbashTransform, decode: atbashTransform
    },
    {
        id: "baconian", name: "Baconian", category: "ciphers", kind: "bidirectional",
        keywords: "bacon binary ab steganography cipher",
        options: [],
        encode: baconianEncode, decode: baconianDecode
    },
    {
        id: "railfence", name: "Rail Fence", category: "ciphers", kind: "bidirectional",
        keywords: "zigzag transposition rails cipher",
        options: [
            { key: "rails", label: "Rails", type: "int", min: 2, max: 100, defaultValue: 3 },
            { key: "offset", label: "Offset", type: "int", min: 0, max: 197, defaultValue: 0 }
        ],
        encode: function(s, o) { return railFenceTransform(s, o, false) },
        decode: function(s, o) { return railFenceTransform(s, o, true) }
    },
    {
        id: "monoalphabetic", name: "Substitution", category: "ciphers", kind: "bidirectional",
        keywords: "monoalphabetic alphabet cipher",
        options: [
            { key: "alphabet", label: "Alphabet", type: "text", defaultValue: "QWERTYUIOPASDFGHJKLZXCVBNM", placeholder: "26 unique A-Z letters" }
        ],
        encode: function(s, o) { return monoalphabeticTransform(s, o, false) },
        decode: function(s, o) { return monoalphabeticTransform(s, o, true) }
    },
    {
        id: "affine", name: "Affine", category: "ciphers", kind: "bidirectional",
        keywords: "linear modular math cipher",
        options: [
            { key: "multiplier", label: "Multiplier", type: "int", min: 1, max: 25, defaultValue: 5 },
            { key: "offset", label: "Offset", type: "int", min: 0, max: 25, defaultValue: 8 }
        ],
        encode: function(s, o) { return affineTransform(s, o, false) },
        decode: function(s, o) { return affineTransform(s, o, true) }
    },
    {
        id: "vigenere", name: "Vigenère", category: "ciphers", kind: "bidirectional",
        keywords: "vigenere polyalphabetic cipher key",
        options: [
            { key: "key", label: "Key", type: "text", defaultValue: "LEMON", placeholder: "Alphabetic key..." }
        ],
        encode: function(s, o) { return vigenereTransform(s, o && o.key, false) },
        decode: function(s, o) { return vigenereTransform(s, o && o.key, true) }
    },
    {
        id: "gronsfeld", name: "Gronsfeld", category: "ciphers", kind: "bidirectional",
        keywords: "numeric vigenere polyalphabetic cipher",
        options: [
            { key: "key", label: "Key", type: "text", defaultValue: "31415", placeholder: "Digits 0-9..." }
        ],
        encode: function(s, o) { return gronsfeldTransform(s, o, false) },
        decode: function(s, o) { return gronsfeldTransform(s, o, true) }
    },
    {
        id: "beaufort", name: "Beaufort", category: "ciphers", kind: "self-inverse",
        keywords: "reciprocal polyalphabetic cipher",
        options: [
            { key: "key", label: "Key", type: "text", defaultValue: "FORTIFICATION", placeholder: "Alphabetic key..." }
        ],
        encode: beaufortTransform, decode: beaufortTransform
    },
    {
        id: "autokey", name: "Autokey", category: "ciphers", kind: "bidirectional",
        keywords: "running key polyalphabetic cipher",
        options: [
            { key: "key", label: "Key", type: "text", defaultValue: "QUEENLY", placeholder: "Alphabetic key..." }
        ],
        encode: function(s, o) { return autokeyTransform(s, o, false) },
        decode: function(s, o) { return autokeyTransform(s, o, true) }
    },
    {
        id: "columnar", name: "Columnar", category: "ciphers", kind: "bidirectional",
        keywords: "columnar transposition grid cipher",
        options: [
            { key: "key", label: "Key", type: "text", defaultValue: "ZEBRAS", placeholder: "Alphabetic key..." }
        ],
        encode: function(s, o) { return columnarTransform(s, o, false) },
        decode: function(s, o) { return columnarTransform(s, o, true) }
    },
    {
        id: "playfair", name: "Playfair", category: "ciphers", kind: "bidirectional",
        keywords: "digraph polybius 5x5 cipher",
        options: [
            { key: "key", label: "Key", type: "text", defaultValue: "PLAYFAIR", placeholder: "Alphabetic key..." },
            { key: "filler", label: "Filler", type: "choice", choices: [
                { value: "X", label: "X" },
                { value: "Q", label: "Q" },
                { value: "Z", label: "Z" }
            ], defaultValue: "X" }
        ],
        encode: function(s, o) { return playfairTransform(s, o, false) },
        decode: function(s, o) { return playfairTransform(s, o, true) }
    },
    {
        id: "bifid", name: "Bifid", category: "ciphers", kind: "bidirectional",
        keywords: "polybius fractionation period cipher",
        options: [
            { key: "key", label: "Key", type: "text", defaultValue: "FORTIFICATION", placeholder: "Alphabetic key..." },
            { key: "period", label: "Period", type: "int", min: 1, max: 10000, defaultValue: 5 }
        ],
        encode: function(s, o) { return bifidTransform(s, o, false) },
        decode: function(s, o) { return bifidTransform(s, o, true) }
    },
    {
        id: "morse", name: "Morse", category: "ciphers", kind: "bidirectional",
        keywords: "dots dashes telegraph",
        options: [],
        encode: morseEncode, decode: morseDecode
    },

    // --- Authenticated Encryption (AEAD via plugin/aead.py) ---
    {
        id: "aes128gcm", name: "AES-128-GCM", category: "aead", kind: "async-bidirectional",
        encodeLabel: "Encrypt", decodeLabel: "Decrypt",
        keySizeBytes: 16,
        keywords: "aes gcm aead encrypt decrypt authenticated modern crypto",
        options: [
            { key: "key", label: "Key (32 hex)", type: "aead-key", defaultValue: "", placeholder: "32 hex chars (16 bytes)" },
            { key: "aad", label: "AAD", type: "text", defaultValue: "", placeholder: "Optional associated data" }
        ]
    },
    {
        id: "aes256gcm", name: "AES-256-GCM", category: "aead", kind: "async-bidirectional",
        encodeLabel: "Encrypt", decodeLabel: "Decrypt",
        keySizeBytes: 32,
        keywords: "aes gcm aead encrypt decrypt authenticated modern crypto",
        options: [
            { key: "key", label: "Key (64 hex)", type: "aead-key", defaultValue: "", placeholder: "64 hex chars (32 bytes)" },
            { key: "aad", label: "AAD", type: "text", defaultValue: "", placeholder: "Optional associated data" }
        ]
    },
    {
        id: "chacha20poly1305", name: "ChaCha20-Poly1305", category: "aead", kind: "async-bidirectional",
        encodeLabel: "Encrypt", decodeLabel: "Decrypt",
        keySizeBytes: 32,
        keywords: "chacha poly1305 aead encrypt decrypt authenticated modern crypto",
        options: [
            { key: "key", label: "Key (64 hex)", type: "aead-key", defaultValue: "", placeholder: "64 hex chars (32 bytes)" },
            { key: "aad", label: "AAD", type: "text", defaultValue: "", placeholder: "Optional associated data" }
        ]
    },

    // --- Bitwise & Hash ---
    {
        id: "xor", name: "XOR", category: "bitwise", kind: "self-inverse",
        keywords: "bitwise cipher key otp",
        options: [
            { key: "key", label: "Key", type: "text", defaultValue: "42", placeholder: "XOR key..." },
            { key: "keyFormat", label: "Key Format", type: "choice", choices: [
                { value: "text", label: "Text" },
                { value: "hex", label: "Hex" }
            ], defaultValue: "text" },
            { key: "ioFormat", label: "I/O", type: "choice", choices: [
                { value: "text-to-hex", label: "Text -> Hex" },
                { value: "hex-to-text", label: "Hex -> Text" },
                { value: "text", label: "Text -> Text" },
                { value: "hex-to-hex", label: "Hex -> Hex" }
            ], defaultValue: "text-to-hex" }
        ],
        encode: xorTransform, decode: xorTransform
    },
    {
        id: "hashes", name: "Hashes", category: "bitwise", kind: "one-way",
        encodeLabel: "Hash",
        keywords: "md5 sha1 sha256 sha512 crc32 digest checksum",
        options: [
            { key: "algorithm", label: "Algorithm", type: "choice", choices: [
                { value: "all", label: "All" },
                { value: "md5", label: "MD5" },
                { value: "sha1", label: "SHA-1" },
                { value: "sha256", label: "SHA-256" },
                { value: "sha512", label: "SHA-512" },
                { value: "crc32", label: "CRC32" }
            ], defaultValue: "all" },
            { key: "uppercase", label: "Uppercase", type: "bool", defaultValue: false }
        ],
        encode: hashesCompute, decode: hashesCompute
    },

    // --- Inspect ---
    {
        id: "jwt", name: "JWT", category: "inspect", kind: "one-way",
        encodeLabel: "Inspect",
        keywords: "token bearer jws header payload",
        options: [],
        encode: jwtDecode, decode: jwtDecode
    },
    {
        id: "magic", name: "Auto-Detect", category: "inspect", kind: "one-way",
        encodeLabel: "Detect",
        keywords: "magic guess identify analyze",
        options: [],
        encode: magicInspect, decode: magicInspect
    }
]

function getCodec(id) {
    for (var i = 0; i < CODECS.length; i++) {
        if (CODECS[i].id === id) return CODECS[i]
    }
    return CODECS[0]
}

function defaultOptionsFor(id) {
    var codec = getCodec(id)
    var out = {}
    if (!codec || !codec.options) return out
    for (var i = 0; i < codec.options.length; i++) {
        out[codec.options[i].key] = codec.options[i].defaultValue
    }
    return out
}

function filterCodecs(categoryId, query, chainableOnly) {
    var q = (query || "").trim().toLowerCase()
    var out = []
    for (var i = 0; i < CODECS.length; i++) {
        var c = CODECS[i]
        if (chainableOnly && c.kind === "async-bidirectional") continue
        if (categoryId && categoryId !== "all" && c.category !== categoryId && q.length === 0) continue
        if (q.length > 0) {
            var hay = (c.id + " " + c.name + " " + (c.keywords || "") + " " + c.category).toLowerCase()
            if (hay.indexOf(q) < 0) continue
        }
        out.push(c)
    }
    return out
}

function runCodec(id, input, encodeDirection, opts) {
    var codec = getCodec(id)
    if (!codec) throw new Error("Unknown codec: " + id)
    if (codec.kind === "async-bidirectional") {
        throw new Error(codec.name + " runs via the authenticated crypto worker.")
    }
    var merged = defaultOptionsFor(id)
    if (opts) {
        for (var k in opts) {
            if (opts.hasOwnProperty(k)) merged[k] = opts[k]
        }
    }
    if (codec.kind === "one-way" || codec.kind === "self-inverse") {
        return codec.encode(input, merged)
    }
    return encodeDirection ? codec.encode(input, merged) : codec.decode(input, merged)
}

// ============================================================================
// Pipeline / Chaining Runner
// ============================================================================

function runPipeline(input, steps) {
    var current = input
    var trace = []
    for (var i = 0; i < steps.length; i++) {
        var step = steps[i]
        if (step.enabled === false) {
            trace.push({ index: i, codecId: step.codecId, skipped: true, output: current })
            continue
        }
        var codec = getCodec(step.codecId)
        try {
            current = runCodec(step.codecId, current, step.encodeDirection !== false, step.options)
            trace.push({ index: i, codecId: step.codecId, name: codec.name, output: current, error: "" })
        } catch (err) {
            var msg = "Step " + (i + 1) + " (" + codec.name + "): " + (err.message || String(err))
            trace.push({ index: i, codecId: step.codecId, name: codec.name, output: "", error: msg })
            return { output: "", error: msg, trace: trace }
        }
    }
    return { output: current, error: "", trace: trace }
}

function reversePipeline(steps) {
    var reversed = []
    var warnings = []
    for (var i = steps.length - 1; i >= 0; i--) {
        var s = steps[i]
        var codec = getCodec(s.codecId)
        if (codec.kind === "one-way") {
            warnings.push(codec.name + " is one-way and cannot be reversed")
            continue
        }
        var optsCopy = {}
        if (s.options) {
            for (var k in s.options) {
                if (s.options.hasOwnProperty(k)) optsCopy[k] = s.options[k]
            }
        }
        // Flip XOR I/O format when reversing text-to-hex <-> hex-to-text
        if (s.codecId === "xor") {
            if (optsCopy.ioFormat === "text-to-hex") optsCopy.ioFormat = "hex-to-text"
            else if (optsCopy.ioFormat === "hex-to-text") optsCopy.ioFormat = "text-to-hex"
        }
        reversed.push({
            codecId: s.codecId,
            encodeDirection: codec.kind === "self-inverse" ? true : !(s.encodeDirection !== false),
            options: optsCopy,
            enabled: s.enabled !== false
        })
    }
    return { steps: reversed, warnings: warnings }
}
