// Copied from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// Shared/Notifications/NotificationSenderPicture.swift at 7fd8c2127faad08ed6efb3f93be9543e0aa0e358
// (introduced in e435d2d654b0d33a74fe8634b279ed433b536162). Modified by Amble: the user's handle is
// "amble:me"; the `applied` helper for posts made by the app itself is left out (Amble's app posts
// no local notifications). The MIT notice is in legal/third-party-notices.txt (HERMES CONDUIT).
import Intents
import UserNotifications

/// Puts the Bot's face on a notification (Communication Notifications):
/// the notification becomes a message from the Bot, an
/// `INSendMessageIntent` whose sender carries the picture Amble left in
/// the app group (NotificationAvatars). One whose Bot has no picture there,
/// or that iOS won't update, keeps Amble's icon and its words unchanged.
///
/// Needs the Communication Notifications capability
/// (`com.apple.developer.usernotifications.communication`) on the app's
/// and this extension's identifiers; without it iOS ignores the update and
/// shows the push as before.
enum NotificationSenderPicture {
    static func apply(
        to content: UNMutableNotificationContent,
        sender: NotificationAvatars.Sender?,
        picture: Data?,
        completion: @escaping (UNMutableNotificationContent) -> Void
    ) {
        guard let sender, let picture else { return completion(content) }
        let image = INImage(imageData: picture)
        let handle = INPersonHandle(value: sender.handle, type: .unknown)
        let person = INPerson(
            personHandle: handle,
            nameComponents: nil,
            displayName: sender.displayName,
            image: image,
            contactIdentifier: nil,
            customIdentifier: sender.handle,
            isMe: false,
            suggestionType: .none
        )
        let intent = INSendMessageIntent(
            recipients: recipients(of: sender, bot: person),
            outgoingMessageType: .outgoingMessageText,
            content: content.body,
            speakableGroupName: sender.groupName.map { INSpeakableString(spokenPhrase: $0) },
            conversationIdentifier: sender.conversationID,
            serviceName: nil,
            sender: person,
            attachments: nil
        )
        intent.setImage(image, forParameterNamed: \.sender)
        let interaction = INInteraction(intent: intent, response: nil)
        interaction.direction = .incoming
        interaction.donate { _ in
            // A refused donation still lets iOS draw the sender; the
            // update below is what decides.
            guard let updated = try? content.updating(from: intent),
                  let mutable = updated.mutableCopy() as? UNMutableNotificationContent
            else { return completion(content) }
            completion(mutable)
        }
    }

    /// Who the message goes to. iOS shows the conversation's name (the
    /// push's own title) only for a group conversation, one with more than
    /// one recipient; with none it's a one-to-one message titled by the
    /// sender alone. So a push with a title of its own goes to the user and
    /// the Bot; one titled only by the Bot stays one-to-one.
    static func recipients(of sender: NotificationAvatars.Sender, bot: INPerson) -> [INPerson]? {
        guard sender.groupName != nil else { return nil }
        let me = INPerson(
            personHandle: INPersonHandle(value: "amble:me", type: .unknown),
            nameComponents: nil,
            displayName: nil,
            image: nil,
            contactIdentifier: nil,
            customIdentifier: "amble:me",
            isMe: true,
            suggestionType: .none
        )
        return [me, bot]
    }
}
