# Gordiyeh Adaptive Experience

## Scope of version 1

This feature adds a shared browser-environment observer and a common responsive width contract. It is independent from order, inventory, checkout, payment, shipping and Tapin behavior.

### Automatically observed

- Layout viewport width and height.
- Visual viewport width, height and scale, including changes caused by browser zoom/UI or an on-screen keyboard where the browser exposes them.
- Device pixel ratio for diagnostics only; it is not used as a substitute for CSS viewport width.
- Primary and available pointer capabilities (coarse/fine) and hover capabilities.
- Last observed interaction (touch, mouse, pen or keyboard).
- Browser display mode (browser, standalone or fullscreen) and screen orientation.

### Explicit limitations

- The browser does not reliably expose the physical display diagonal or model.
- The observer does not claim to detect a connected physical keyboard.
- Virtual-keyboard presence is not guessed. VisualViewport dimensions are observed instead.
- A TV, signage screen or kiosk purpose is never inferred from resolution or input hardware.
- The default purpose is centrally configured in Admin Settings using `settings.system / VIEW` and `settings.system / EDIT`. A URL parameter can override the purpose for an individual screen, but a disabled display/kiosk profile always falls back to commerce.

## Shared layout contract

The gordiyeh-adaptive-container class is shared by the storefront header, main content, footer and authenticated admin workspace.

The storefront shell and admin workspace preserve their existing baseline widths while using separate, synchronized growth tokens.

| CSS viewport width | Storefront maximum | Admin maximum |
| --- | ---: | ---: |
| Below 1536px | 1280px | 1440px |
| 1536px and above | 1440px | 1600px |
| 1920px and above | 1600px | 1792px |
| 2560px and above | 1920px | 2048px |
| 3200px and above | 2048px | 2304px |

The catalog product grid uses available local width and a minimum 256px card track, rather than assuming a fixed number of columns. The hero height increases gradually only on wide CSS viewports. The support chat panel uses VisualViewport height when exposed by the browser.

## Runtime contract

useAdaptiveExperience() is mounted once by the application root. It publishes browser-observed values as data-adaptive attributes on the root HTML element and updates --gordiyeh-visual-viewport-height. This keeps observation separate from presentation and business rules.

The observer is throttled to one animation frame and cleans up all event and media-query listeners on unmount. It reacts to window resize/orientation, VisualViewport resize/scroll, pointer and keyboard activity, fullscreen/display-mode and visibility changes.

## Test coverage

tests/e2e/adaptive-experience.spec.mjs verifies wide viewport sizing, narrow/split-screen overflow safety, hybrid input tracking, kiosk cookie cleanup and fail-closed behavior when server logout fails in Chromium. Real TV remotes, mobile virtual keyboards, foldable hinge areas and physical hybrid devices still require device-level QA.

## Purpose profiles and remote navigation

- `/?experience=commerce` is the default standard storefront profile.
- `/?experience=display` marks a display/signage session and enables a stronger visible focus treatment.
- `/?experience=kiosk` marks a public kiosk session and enables the same remote focus treatment.
- The profile is published as `data-adaptive-purpose` on the root HTML element. Invalid values never enable a restricted profile.
- Settings and the playlist are persisted in the existing SQLite KV store (no schema migration). The public read API exposes only enabled playlist entries within their time window; admin read/write APIs require `settings.system / VIEW` and `settings.system / EDIT` respectively.
- The playlist supports up to 24 image/video items, a duration per item, start/end dates, enable/disable and manual ordering. The display view rotates items and fetches updated public configuration every 60 seconds. Media accepts HTTPS URLs or internal `/uploads/` paths only.
- In display/kiosk profiles, arrow keys move focus to the nearest visible interactive control in the requested direction. Native Enter/Space activation remains intact. Arrow keys inside text inputs, selects and editable controls are not intercepted; when focus is inside a dialog, navigation is scoped to that dialog so focus cannot escape it. Browser Back keys are blocked in display/kiosk mode to avoid accidental exit; within an active dialog they are translated to Escape. Backspace remains native inside editable controls.
- The web app only handles Back key events that the browser exposes to JavaScript. It cannot block OS-level Home/Back navigation, browser chrome, or force kiosk lockdown; those controls require managed-device/OS configuration.
- Kiosk inactivity displays a warning first. At expiry, it calls the existing session-logout endpoint to revoke the current verified customer session and expire both `HttpOnly` customer and guest cookies. Only after the server confirms the logout response does it clear browser-local customer/support caches, local order summaries, checkout idempotency state and order-scoped payment-verification tokens, then reload the kiosk start route. If server logout fails, the kiosk remains blocked and offers a retry; local customer data is not cleared before server confirmation. It does not delete server orders or server customer accounts, and it never clears administrator cookies. The timer pauses while the page is hidden and defers while customer dialogs or checkout/payment flows are active.

## Remaining production work

1. Run device-level QA on representative TV browsers/remotes, Android/iOS kiosk browsers, mobile virtual keyboards, foldables and split-screen configurations.
2. Verify target media codecs, image/video sizes and reliable delivery for the actual signage screens.
3. Decide whether public kiosk deployment requires managed-device browser lockdown or operating-system kiosk enrollment; browser code cannot prevent browser/OS exit.
4. Review venue-specific privacy/retention requirements before enabling kiosk session cleanup on shared devices.

## Rollback

Revert the Adaptive Experience feature commit. No database migration, environment variable, secret, payment flow or external integration is required.
