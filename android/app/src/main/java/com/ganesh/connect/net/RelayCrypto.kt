package com.ganesh.connect.net

import android.util.Base64
import org.json.JSONObject
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Matches desktop/electron/relayClient.cjs wire-for-wire:
 *   roomId = SHA-256("droidlink-room-v1:" + token).hex.take(32)
 *   key    = SHA-256("droidlink-e2ee-v1:" + token)
 *   JSON   = { "e2ee": 1, "iv": base64(12B), "ct": base64(ciphertext + 16B tag) }
 *   Binary = [12B IV][ciphertext + 16B tag]
 */
object RelayCrypto {
    private val rng = SecureRandom()

    private fun sha256(input: String): ByteArray {
        val md = MessageDigest.getInstance("SHA-256")
        return md.digest(input.toByteArray(Charsets.UTF_8))
    }

    fun deriveRoomId(token: String): String {
        return sha256("droidlink-room-v1:$token")
            .joinToString("") { "%02x".format(it) }
            .take(32)
    }

    fun deriveKey(token: String): SecretKeySpec {
        return SecretKeySpec(sha256("droidlink-e2ee-v1:$token"), "AES")
    }

    fun derivePairCodeRoomId(code: String): String {
        return sha256("droidlink-paircode-room-v1:$code")
            .joinToString("") { "%02x".format(it) }
            .take(32)
    }

    fun derivePairCodeKey(code: String): SecretKeySpec {
        return SecretKeySpec(sha256("droidlink-paircode-e2ee-v1:$code"), "AES")
    }

    fun encryptJson(key: SecretKeySpec, plainJson: String): String {
        val iv = ByteArray(12).also { rng.nextBytes(it) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv))
        val ct = cipher.doFinal(plainJson.toByteArray(Charsets.UTF_8))
        return JSONObject().apply {
            put("e2ee", 1)
            put("iv", Base64.encodeToString(iv, Base64.NO_WRAP))
            put("ct", Base64.encodeToString(ct, Base64.NO_WRAP))
        }.toString()
    }

    fun decryptJson(key: SecretKeySpec, envelopeText: String): String? {
        return try {
            val env = JSONObject(envelopeText)
            if (env.optInt("e2ee", 0) != 1) return null
            val iv = Base64.decode(env.getString("iv"), Base64.DEFAULT)
            val ct = Base64.decode(env.getString("ct"), Base64.DEFAULT)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
            String(cipher.doFinal(ct), Charsets.UTF_8)
        } catch (_: Exception) {
            null
        }
    }

    fun encryptBinary(key: SecretKeySpec, plain: ByteArray): ByteArray {
        val iv = ByteArray(12).also { rng.nextBytes(it) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv))
        val ct = cipher.doFinal(plain)
        return ByteArray(12 + ct.size).also {
            System.arraycopy(iv, 0, it, 0, 12)
            System.arraycopy(ct, 0, it, 12, ct.size)
        }
    }
}
