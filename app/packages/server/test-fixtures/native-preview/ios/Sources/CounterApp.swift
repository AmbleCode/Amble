import SwiftUI

@main
struct CounterApp: App {
    var body: some Scene {
        WindowGroup { ContentView() }
    }
}

struct ContentView: View {
    @State private var count = 0
    @State private var text = ""

    var body: some View {
        VStack(spacing: 20) {
            Text("Amble iOS Fixture")
            Text("Count: \(count)").accessibilityIdentifier("counter-value")
            Button("Increment") { count += 1 }
            TextField("Preview text", text: $text).accessibilityIdentifier("preview-text")
        }
        .padding()
    }
}
