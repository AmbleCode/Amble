package org.amble.wake

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress

/**
 * Client-side Wake-on-LAN sender. Ported from the retired
 * `apps/mobile/modules/amble-wake` module, keeping only the `send` capability:
 * host discovery is owned by the client-preview/account features.
 *
 * A sleeping host cannot transmit, so the paired client broadcasts the magic
 * packet on its own LAN. No arbitrary payload or port is exposed.
 */
class AmbleWakeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AmbleWake")
    AsyncFunction("send") { mac: String, broadcast: String ->
      require(Regex("^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$").matches(mac)) { "WAKE_SEND_FAILED" }
      val octets = broadcast.split(".").map { it.toIntOrNull() ?: -1 }
      require(octets.size == 4 && octets.all { it in 0..255 } &&
        (octets[0] == 10 || (octets[0] == 172 && octets[1] in 16..31) ||
        (octets[0] == 192 && octets[1] == 168) || (octets[0] == 169 && octets[1] == 254))) { "WAKE_SEND_FAILED" }
      val bytes = mac.split(":").map { it.toInt(16).toByte() }
      require(bytes.any { it.toInt() != 0 } && (bytes[0].toInt() and 1) == 0) { "WAKE_SEND_FAILED" }
      val packet = ByteArray(102) { if (it < 6) 0xff.toByte() else bytes[(it - 6) % 6] }
      DatagramSocket().use { socket ->
        socket.broadcast = true
        val target = InetAddress.getByAddress(octets.map { it.toByte() }.toByteArray())
        repeat(3) { socket.send(DatagramPacket(packet, packet.size, target, 9)) }
      }
    }
  }
}
