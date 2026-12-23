# Architecture

- Keep task management and classroom state in separate React providers so existing task behavior remains isolated; classroom records live under `src/classroom/` and persist locally until a future controller integration.
- Render course overview sections from typed module configuration rather than fixed page markup so visibility, order, layout, and titles remain course-specific.
