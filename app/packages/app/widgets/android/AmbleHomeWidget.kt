package org.amble.widgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import __APP_PACKAGE__.R

/** Three static shortcuts; the widget reads and stores nothing. */
class AmbleHomeWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val views = RemoteViews(context.packageName, R.layout.amble_widget)
    link(context, views, R.id.amble_widget_new_chat, 1, "amble:///new")
    link(context, views, R.id.amble_widget_open, 2, "amble://")
    link(context, views, R.id.amble_widget_bots, 3, "amble:///dots")
    manager.updateAppWidget(ids, views)
  }

  private fun link(context: Context, views: RemoteViews, view: Int, request: Int, url: String) {
    val intent =
      Intent(Intent.ACTION_VIEW, Uri.parse(url))
        .setPackage(context.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val pending =
      PendingIntent.getActivity(
        context,
        request,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    views.setOnClickPendingIntent(view, pending)
  }
}
