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
- A TV, signage screen or kiosk purpose is not inferred from resolution or input hardware.
- Purpose profiles such as commerce, display/signage and kiosk must be explicitly selected/configured in a future phase.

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

tests/e2e/adaptive-experience.spec.mjs verifies wide viewport sizing, narrow/split-screen overflow safety, and hybrid input tracking in Chromium. Real TV remotes, mobile virtual keyboards, foldable hinge areas and physical hybrid devices still require device-level QA.

## Future phases

1. Add an explicit experience-purpose setting (commerce, display/signage, kiosk) with safe defaults and authorized admin control.
2. Add remote-friendly focus navigation and kiosk session reset/timeout policies.
3. Add signage scheduling/content rotation and idle-state behavior.
4. Expand device/browser matrix testing before enabling those modes in production.

## Rollback

Revert the Adaptive Experience feature commit. No database migration, environment variable, secret, payment flow or external integration is required.
