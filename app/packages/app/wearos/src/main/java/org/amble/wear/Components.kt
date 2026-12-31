package org.amble.wear

import android.text.format.DateFormat
import android.text.format.DateUtils
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.Icon
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.Switch
import androidx.wear.compose.material.Text
import androidx.wear.compose.material.ToggleChip

val Attention = Color(0xFFF5A63D)
val Ready = Color(0xFF4DB878)
val Danger = Color(0xFFED5C5C)
val Accent = Color(0xFF6B9EFA)
val Quiet = Color(0xFFA8ADB8)

/** Ticks while the app is on screen, so ages and freshness stay true. */
val LocalNow = compositionLocalOf { System.currentTimeMillis() }

/** The phone's accent when it shared a valid one, else Amble blue. */
fun accentColor(hex: String?): Color =
  if (hex != null && Regex("^#[0-9A-Fa-f]{6}$").matches(hex)) Color(0xFF000000L or hex.drop(1).toLong(16))
  else Accent

fun stateColor(state: String): Color = when (state) {
  "needsYou", "needsInput" -> Attention
  "attention", "error" -> Danger
  "ready" -> Ready
  "working" -> Accent
  else -> Quiet
}

@Composable
fun clockTime(millis: Long): String = DateFormat.getTimeFormat(LocalContext.current).format(millis)

@Composable
fun weekdayTime(millis: Long): String {
  val context = LocalContext.current
  val day = DateUtils.formatDateTime(context, millis, DateUtils.FORMAT_SHOW_WEEKDAY or DateUtils.FORMAT_ABBREV_WEEKDAY)
  return "$day ${clockTime(millis)}"
}

/** "5 min. ago" or "In 5 min.". */
@Composable
fun relative(millis: Long): String =
  DateUtils.getRelativeTimeSpanString(millis, LocalNow.current, DateUtils.SECOND_IN_MILLIS, DateUtils.FORMAT_ABBREV_RELATIVE).toString()

fun ScalingLazyListScope.line(
  text: String, color: Color = Color.White, small: Boolean = false, bold: Boolean = false,
  center: Boolean = true, key: Any? = null,
) {
  item(key = key) {
    Text(
      text,
      modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
      color = color,
      textAlign = if (center) TextAlign.Center else TextAlign.Start,
      fontWeight = if (bold) FontWeight.SemiBold else null,
      style = if (small) MaterialTheme.typography.caption2 else MaterialTheme.typography.body2,
    )
  }
}

fun ScalingLazyListScope.header(text: String) = line(text, bold = true, color = Quiet)

/** A command, shown whole in a fixed-width face. */
fun ScalingLazyListScope.commandBlock(text: String) {
  item {
    Text(
      text,
      modifier = Modifier.fillMaxWidth().background(Color(0xFF1C1F26), RoundedCornerShape(8.dp)).padding(8.dp),
      fontFamily = FontFamily.Monospace,
      fontSize = 12.sp,
    )
  }
}

enum class Tone { PLAIN, PRIMARY, DANGER }

@Composable
fun ActionChip(
  label: String, secondary: String? = null, icon: ImageVector? = null, enabled: Boolean = true,
  tone: Tone = Tone.PLAIN, iconTint: Color? = null, leading: (@Composable () -> Unit)? = null,
  onClick: () -> Unit,
) {
  Chip(
    modifier = Modifier.fillMaxWidth(),
    enabled = enabled,
    colors = when (tone) {
      Tone.PLAIN -> ChipDefaults.secondaryChipColors()
      // A disabled primary chip is unreadable, so it is drawn plain.
      Tone.PRIMARY -> if (enabled) ChipDefaults.primaryChipColors() else ChipDefaults.secondaryChipColors()
      Tone.DANGER -> ChipDefaults.secondaryChipColors(contentColor = Danger, iconColor = Danger)
    },
    label = { Text(label, maxLines = 3, overflow = TextOverflow.Ellipsis) },
    secondaryLabel = secondary?.let { { Text(it, maxLines = 2, overflow = TextOverflow.Ellipsis) } },
    icon = leading?.let { { it() } }
      ?: icon?.let {
        { Icon(it, contentDescription = null, tint = iconTint ?: if (tone == Tone.DANGER) Danger else Color.White) }
      },
    onClick = onClick,
  )
}

fun ScalingLazyListScope.row(
  label: String, secondary: String? = null, icon: ImageVector? = null, enabled: Boolean = true,
  tone: Tone = Tone.PLAIN, iconTint: Color? = null, key: Any? = null,
  leading: (@Composable () -> Unit)? = null, onClick: () -> Unit,
) {
  item(key = key) { ActionChip(label, secondary, icon, enabled, tone, iconTint, leading, onClick) }
}

fun ScalingLazyListScope.toggle(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
  item {
    ToggleChip(
      modifier = Modifier.fillMaxWidth(),
      checked = checked,
      onCheckedChange = onChange,
      label = { Text(label, maxLines = 2) },
      toggleControl = { Switch(checked = checked) },
    )
  }
}

/** The ball look: the same eight palettes the phone draws, chosen by the number it sends. */
private val palettes = listOf(
  listOf(0xFFA8F5E3, 0xFF17D6A8, 0xFF5A66E8), listOf(0xFFCBD5FF, 0xFF7EA6FF, 0xFF3F4BC7),
  listOf(0xFFBDE8FF, 0xFF4DA9FF, 0xFF2E56C9), listOf(0xFFB5FFF4, 0xFF12D5D0, 0xFF1973B8),
  listOf(0xFFFFF0A1, 0xFFFFB13D, 0xFFD96B1F), listOf(0xFFFFC6D3, 0xFFFF6A86, 0xFF9E2F6E),
  listOf(0xFFE6CBFF, 0xFFB97AFF, 0xFF5A46D4), listOf(0xFFD9F99D, 0xFF47D98A, 0xFF0E8B74),
)

/** A Bot's face. Never a blank: a missing picture shows its ball, or the Bot's initial. */
@Composable
fun Face(look: BotLook, initial: String, state: String, size: Dp, store: Store, version: Int) {
  val rev = pictureRev(look.rev)
  val picture = remember(rev, version) { rev?.let(store::picture)?.asImageBitmap() }
  val dim = if (state == "offline") Modifier.alpha(0.5f) else Modifier
  Box(dim.size(size), contentAlignment = Alignment.Center) {
    if (picture != null) {
      Image(picture, contentDescription = null, modifier = Modifier.size(size))
    } else if (look.kind == "orb" || look.color != null) {
      val stops = look.colors.filter { Regex("^#?[0-9A-Fa-f]{6}$").matches(it) }
        .map { Color(0xFF000000L or it.removePrefix("#").toLong(16)) }
      val fills = if (stops.size >= 2) stops
      else palettes[Math.floorMod(look.color ?: 0, palettes.size)].map { Color(it) }
      var circle = Modifier.size(size).background(Brush.linearGradient(fills), CircleShape)
      if (state == "needsYou" || state == "working" || state == "attention") {
        circle = circle.border(maxOf(2f, size.value / 16).dp, stateColor(state), CircleShape)
      }
      Box(circle)
    } else {
      Box(Modifier.size(size).background(Color(0x29FFFFFF), CircleShape), contentAlignment = Alignment.Center) {
        Text(initial, fontSize = (size.value * 0.45f).sp, fontWeight = FontWeight.SemiBold)
      }
    }
  }
}

/** A state as a shape, a color and words. */
fun botStateText(bot: Bot): String = "${statusMark(bot.state)} ${bot.stateLabel}"

private fun inline(text: String) = buildAnnotatedString {
  for (span in inlineSpans(text)) {
    withStyle(
      SpanStyle(
        fontWeight = if (span.bold) FontWeight.Bold else null,
        fontStyle = if (span.italic) FontStyle.Italic else null,
        fontFamily = if (span.code) FontFamily.Monospace else null,
        textDecoration = if (span.link) TextDecoration.Underline else null,
      ),
    ) { append(span.text) }
  }
}

/** A reply with its formatting. Links are shown but never opened from the wrist. */
@Composable
fun MarkdownText(blocks: List<Block>) {
  val style = MaterialTheme.typography.body2
  // Inset, so a round screen does not cut off the start of a line.
  Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
    for (block in blocks) {
      when (block) {
        is Block.Paragraph -> Text(inline(block.text), style = style)
        is Block.Heading -> Text(
          inline(block.text),
          style = if (block.level <= 2) MaterialTheme.typography.title3 else style,
          fontWeight = FontWeight.Bold,
        )
        is Block.Item -> Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
          Text(block.marker, style = style, color = Quiet)
          Text(inline(block.text), style = style)
        }
        is Block.Code -> Text(
          block.text,
          modifier = Modifier.fillMaxWidth().background(Color(0x80000000), RoundedCornerShape(6.dp)).padding(6.dp),
          fontFamily = FontFamily.Monospace,
          fontSize = 11.sp,
        )
      }
    }
  }
}
