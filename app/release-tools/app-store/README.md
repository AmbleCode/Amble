# App Store review command

The existing `submit_review` Fastlane lane lives here so it cannot be implicitly
loaded by the Android project's curated Publish commands. Its Appfile, identity,
credentials and automatic release are unchanged.

To run it deliberately, set the existing `ASC_KEY_ID`, `ASC_ISSUER_ID` and
`ASC_KEY_P8` inputs, then run from this directory:

```sh
fastlane ios submit_review
```

`APP_VERSION` and `APP_BUILD_VERSION` select the exact build as before. Without
them the lane selects the latest eligible build. The lane skips while another App Store review is in
flight; set `REPLACE_IN_REVIEW=true` to cancel that review and submit this build instead.
`fastlane ios review_status` and `fastlane ios cancel_review` inspect and cancel a review. This command submits an existing
iOS build for review with automatic release; it does not build or upload Android.

For Android, open `app/packages/app` as the project in Amble and use **Publish →
Mobile → Google Play**. The host still rejects project Fastfiles and Pluginfiles.

Listing text is not sent by this lane. Before submitting, run the
[store listing sync](../../../docs/releases/store-listing-sync.md) from the repository root.
