package org.amble.wake

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.MulticastSocket
import java.net.NetworkInterface

private val WAKE_PORTS = intArrayOf(9, 7)

private fun parseIPv4(value: String): List<Int>? {
  val parts = value.split(".")
  if (parts.size != 4) return null
  if (parts.any { part -> part.isEmpty() || part.length > 3 || !part.all { it.isDigit() } }) return null
  val octets = parts.map { it.toIntOrNull() ?: return null }
  if (octets.any { it !in 0..255 }) return null
  return octets
}

private fun isPrivateIPv4(value: String): Boolean {
  val octets = parseIPv4(value) ?: return false
  val a = octets[0]
  val b = octets[1]
  return a == 10 || (a == 172 && b in 16..31) || (a == 192 && b == 168) || (a == 169 && b == 254)
}

private fun isAllowedWakeDestination(value: String): Boolean {
  if (value == "255.255.255.255") return true
  if (value.equals("ff02::1", ignoreCase = true)) return true
  return isPrivateIPv4(value)
}

/**
 * Client-side Wake-on-LAN sender. Ported from the retired
 * `apps/mobile/modules/amble-wake` module, keeping only the `send` capability:
 * host discovery is owned by the client-preview/account features.
 *
 * A sleeping host cannot transmit, so the paired client sends the fixed magic
 * packet across the fixed wake ports to the host-derived destinations, the
 * limited broadcast, every current IPv4 interface broadcast, and ff02::1 on
 * each current interface. No arbitrary payload, port or public destination is
 * exposed.
 */
class AmbleWakeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AmbleWake")
    AsyncFunction("send") { mac: String, destinations: List<String> ->
      require(Regex("^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$").matches(mac)) { "WAKE_SEND_FAILED" }
      val bytes = mac.split(":").map { it.toInt(16).toByte() }
      require(bytes.any { it.toInt() != 0 } && (bytes[0].toInt() and 1) == 0) { "WAKE_SEND_FAILED" }
      require(destinations.isNotEmpty() && destinations.size <= 32) { "WAKE_SEND_FAILED" }
      require(destinations.all { isAllowedWakeDestination(it) }) { "WAKE_SEND_FAILED" }
      val packet = ByteArray(102) { if (it < 6) 0xff.toByte() else bytes[(it - 6) % 6] }

      val ipv4 = LinkedHashSet<String>()
      for (destination in destinations) {
        if (!destination.equals("ff02::1", ignoreCase = true)) ipv4.add(destination)
      }
      ipv4.add("255.255.255.255")
      val interfaces = mutableListOf<NetworkInterface>()
      try {
        val enumeration = NetworkInterface.getNetworkInterfaces()
        if (enumeration != null) {
          while (enumeration.hasMoreElements()) {
            val iface = enumeration.nextElement()
            if (!iface.isUp || iface.isLoopback) continue
            interfaces.add(iface)
            try {
              for (interfaceAddress in iface.interfaceAddresses) {
                val address = interfaceAddress.address
                if (address is Inet4Address) {
                  val broadcast = interfaceAddress.broadcast ?: continue
                  val value = broadcast.hostAddress ?: continue
                  if (isPrivateIPv4(value)) ipv4.add(value)
                }
              }
            } catch (_: Exception) {}
          }
        }
      } catch (_: Exception) {}

      var anySent = false
      for (destination in ipv4) {
        val target = try {
          InetAddress.getByName(destination)
        } catch (_: Exception) {
          continue
        }
        try {
          DatagramSocket().use { socket ->
            socket.broadcast = true
            for (port in WAKE_PORTS) {
              try {
                socket.send(DatagramPacket(packet, packet.size, target, port))
                anySent = true
              } catch (_: Exception) {}
            }
          }
        } catch (_: Exception) {}
      }

      if (interfaces.isNotEmpty()) {
        val multicast = try {
          InetAddress.getByName("ff02::1")
        } catch (_: Exception) {
          null
        }
        if (multicast != null) {
          for (iface in interfaces) {
            try {
              MulticastSocket().use { socket ->
                socket.networkInterface = iface
                socket.timeToLive = 1
                for (port in WAKE_PORTS) {
                  try {
                    socket.send(DatagramPacket(packet, packet.size, multicast, port))
                    anySent = true
                  } catch (_: Exception) {}
                }
              }
            } catch (_: Exception) {}
          }
        }
      }

      require(anySent) { "WAKE_SEND_FAILED" }
    }
  }
}
