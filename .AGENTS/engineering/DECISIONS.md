# Decisions

- Reuse system Chromium, the existing fixture, and the pinned Node toolchain. Preserve security checks and avoid cross-user caching.
- Keep the current breadcrumb visual design and use URL-derived selection plus pending feedback.
- Load tab-specific Assessments data only when that tab is active. Keep the recent-attempt resume affordance available across tabs.
- Keep fixture support in a separate Git checkpoint so product changes can be reviewed independently.
