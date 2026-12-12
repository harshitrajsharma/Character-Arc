# Decisions

- Reuse system Chromium, the existing fixture, and the pinned Node toolchain. Preserve security checks and avoid cross-user caching.
- Keep the current breadcrumb visual design and use URL-derived selection plus pending feedback.
- Load tab-specific Assessments data only when that tab is active. Keep the recent-attempt resume affordance available across tabs.
- Keep fixture support in a separate Git checkpoint so product changes can be reviewed independently.

- Make the workspace a study home with a single next action, an upcoming schedule and the latest evaluated result. Keep library navigation alongside study context.
- Pause Goals & Paths through a code-level availability check. Preserve the tool definition, routes and existing workspace records so the feature can return later.
- Stream exam recommendations and subjects after the authorized exam header. Keep full curriculum and attempt evidence on the server and pass only card summaries to the browser.
