package com.amble.fixture

import android.app.Activity
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView

class MainActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val layout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val title = TextView(this).apply { text = "Amble Kotlin native preview fixture v1" }
        val input = EditText(this).apply { hint = "Preview input" }
        val button = Button(this).apply { text = "Increment" }
        var count = 0
        button.setOnClickListener {
            count += 1
            title.text = "Amble Kotlin native preview fixture v1 count=$count"
        }
        layout.addView(title)
        layout.addView(input)
        layout.addView(button)
        setContentView(layout)
    }
}
