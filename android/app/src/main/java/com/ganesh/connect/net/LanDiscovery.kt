package com.ganesh.connect.net

import com.google.gson.JsonParser
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.SocketTimeoutException

data class DiscoveredMac(
    val id: String,
    val name: String,
    val host: String,
    val altHosts: List<String>,
    val port: Int
)

/**
 * Zero-dependency UDP Wi-Fi discovery responder client (port 8766).
 * Finds DroidLink Macs on the exact same Wi-Fi network without QR codes or typing IPs.
 */
object LanDiscovery {
    private const val DISCOVERY_PORT = 8766
    private const val PROBE = "DROIDLINK_DISCOVER_V1"

    fun discover(timeoutMs: Int = 1200): List<DiscoveredMac> {
        val found = LinkedHashMap<String, DiscoveredMac>()
        var socket: DatagramSocket? = null
        try {
            socket = DatagramSocket().apply {
                broadcast = true
                soTimeout = 350
            }

            val targets = LinkedHashSet<InetAddress>()
            targets.add(InetAddress.getByName("255.255.255.255"))
            try {
                val ifaces = NetworkInterface.getNetworkInterfaces()
                while (ifaces != null && ifaces.hasMoreElements()) {
                    val iface = ifaces.nextElement()
                    if (!iface.isUp || iface.isLoopback) continue
                    for (ia in iface.interfaceAddresses) {
                        val bcast = ia.broadcast ?: continue
                        targets.add(bcast)
                    }
                }
            } catch (_: Exception) {
            }

            val probeBytes = PROBE.toByteArray(Charsets.UTF_8)
            for (addr in targets) {
                try {
                    val pkt = DatagramPacket(probeBytes, probeBytes.size, addr, DISCOVERY_PORT)
                    socket.send(pkt)
                } catch (_: Exception) {
                }
            }

            val deadline = System.currentTimeMillis() + timeoutMs
            val buf = ByteArray(2048)
            while (System.currentTimeMillis() < deadline) {
                val resp = DatagramPacket(buf, buf.size)
                try {
                    socket.receive(resp)
                    val text = String(resp.data, 0, resp.length, Charsets.UTF_8)
                    val obj = JsonParser.parseString(text).asJsonObject
                    if (obj.get("type")?.asString != "droidlink_beacon") continue
                    val id = obj.get("id")?.asString ?: resp.address.hostAddress.orEmpty()
                    val name = obj.get("name")?.asString ?: "Mac"
                    val host = resp.address.hostAddress?.takeIf { it.isNotBlank() }
                        ?: obj.get("host")?.asString.orEmpty()
                    val port = if (obj.has("port")) obj.get("port").asInt else 8765
                    val alts = mutableListOf<String>()
                    if (obj.has("altHosts") && obj.get("altHosts").isJsonArray) {
                        for (el in obj.getAsJsonArray("altHosts")) {
                            val s = el.asString.trim()
                            if (s.isNotBlank() && s != host) alts.add(s)
                        }
                    }
                    if (host.isNotBlank()) {
                        found[id] = DiscoveredMac(id = id, name = name, host = host, altHosts = alts, port = port)
                    }
                } catch (_: SocketTimeoutException) {
                    // keep polling until deadline
                } catch (_: Exception) {
                    // ignore malformed packet
                }
            }
        } catch (_: Exception) {
        } finally {
            try {
                socket?.close()
            } catch (_: Exception) {
            }
        }
        return found.values.toList()
    }
}
