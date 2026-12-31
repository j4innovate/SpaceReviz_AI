# SpaceReviz AI — Backend API Reference

* **Main API Base URL:** `http://localhost:4000` (Node.js + Express)
* **AI Agent Service Base URL:** `http://localhost:8000` (Python + FastAPI)
* **Authentication:** Send `Authorization: Bearer <jwt_token>` on all protected routes.
* **Tenant Isolation:** `organisationId` and `userId` are always derived from the verified JWT, never from the request body or query string.

---

## 1. Health Endpoints

### `GET /health`
* **Auth:** Public
* **Output (`200`):** `{ "status": "ok", "service": "spacereviz-api", "timestamp": "..." }`

### `GET /health/db`
* **Auth:** Public
* **Output (`200`):** `{ "status": "ok", "database": "connected" }`
* **Errors:** `500` `{ "status": "error", "database": "disconnected", "message": "..." }`

---

## 2. Authentication (`/api/auth`)

### `POST /api/auth/register`
* **Auth:** Public (creates a new organisation automatically; `admin` role and joining existing organisations are forbidden).
* **Input:** `{ "name": "string", "email": "string", "password": "string (>=8 chars)", "role": "builder|staff|designer", "organisationName": "string (optional)" }`
* **Output (`201`):** `{ "user": { "id", "organisation_id", "name", "email", "role", "created_at" }, "token": "..." }`
* **Errors:** `400` missing fields / `PASSWORD_TOO_SHORT` / `INVALID_ROLE`, `403` `ADMIN_REGISTRATION_FORBIDDEN`, `409` `EMAIL_ALREADY_EXISTS`, `500` `DATABASE_ERROR`

### `POST /api/auth/login`
* **Auth:** Public
* **Input:** `{ "email": "string", "password": "string" }`
* **Output (`200`):** `{ "user": { "id", "organisation_id", "name", "email", "role" }, "token": "..." }`
* **Errors:** `400` missing fields, `401` `INVALID_CREDENTIALS`, `500` `DATABASE_ERROR`

### `GET /api/auth/me`
* **Auth:** Bearer Token
* **Output (`200`):** `{ "user": { "id", "organisation_id", "name", "email", "role", "created_at" } }`
* **Errors:** `401` `UNAUTHORIZED` / `INVALID_OR_EXPIRED_TOKEN`, `404` `USER_NOT_FOUND`

---

## 3. Projects (`/api/projects`)

### `GET /api/projects/summary`
* **Auth:** Bearer Token
* **Output (`200`):** `{ "organisation": { "id", "name", "token_limit", "tokens_used", "is_active" }, "totalProjects": number, "jobs": { "active_jobs", "completed_jobs", "failed_jobs" } }`
* **Errors:** `401` unauthorized, `500` `DATABASE_ERROR`

### `GET /api/projects`
* **Auth:** Bearer Token
* **Output (`200`):** `{ "projects": [ { "id", "organisation_id", "name", "unit_system", "created_at" } ] }`
* **Errors:** `401` unauthorized, `500` `DATABASE_ERROR`

### `POST /api/projects`
* **Auth:** Bearer Token
* **Input:** `{ "name": "string", "unitSystem": "feet|metres" }`
* **Output (`201`):** `{ "project": { "id", "organisation_id", "name", "unit_system", "created_at" } }`
* **Errors:** `400` missing `name` or invalid `unitSystem`, `401` unauthorized, `500` `DATABASE_ERROR`

---

## 4. Rooms (`/api/rooms`)

### `GET /api/rooms/project/:projectId`
* **Auth:** Bearer Token
* **Output (`200`):** `{ "rooms": [ ... ] }`
* **Errors:** `401` unauthorized, `500` `DATABASE_ERROR`

### `GET /api/rooms/:id`
* **Auth:** Bearer Token
* **Output (`200`):** `{ "room": { "id", "project_id", "name", "room_type", "length", "width", "height", "doors_json", "windows_json", "floor_plan_key", "photo_key", "features_confirmed", "created_at" } }`
* **Errors:** `401` unauthorized, `404` `ROOM_NOT_FOUND`, `500` `DATABASE_ERROR`

### `POST /api/rooms`
* **Auth:** Bearer Token
* **Input:** `{ "projectId": "uuid", "name": "string", "roomType": "string", "length": number>0, "width": number>0, "height": number>0, "doors": [], "windows": [] }`
* **Output (`201`):** `{ "room": { ... } }`
* **Errors:** `400` missing fields / `INVALID_MEASUREMENTS`, `401` unauthorized, `404` `PROJECT_NOT_FOUND`, `500` `DATABASE_ERROR`

### `POST /api/rooms/:id/confirm-features`
* **Auth:** Bearer Token
* **Input:** `{ "length": number>0, "width": number>0, "height": number>0, "doors": [], "windows": [] }` (all optional)
* **Output (`200`):** `{ "room": { ..., "features_confirmed": true } }`
* **Errors:** `400` `INVALID_MEASUREMENTS`, `401` unauthorized, `404` `ROOM_NOT_FOUND`, `500` `DATABASE_ERROR`

---

## 5. Design Sessions & Versions (`/api/sessions`)

### `GET /api/sessions/room/:roomId`
* **Auth:** Bearer Token
* **Output (`200`):** `{ "sessions": [ { "id", "room_id", "status", "preferences_json", "created_at", "updated_at" } ] }`

### `POST /api/sessions`
* **Auth:** Bearer Token
* **Input:** `{ "roomId": "uuid", "preferences": {} }`
* **Output (`201`):** `{ "session": { "id", "room_id", "status": "needs_input", "preferences_json", "created_at" } }`
* **Errors:** `400` missing `roomId`, `401` unauthorized, `404` `ROOM_NOT_FOUND`

### `PATCH /api/sessions/:id/preferences`
* **Auth:** Bearer Token
* **Input:** `{ "preferences": { "theme": "...", "wall_finish": "...", "floor_material": "...", "wood_laminate": "...", "fabric": "...", "pop_ceiling": "...", "lighting_setup": "...", "pooja_corner": boolean, "avoid": [] } }`
* **Output (`200`):** `{ "session": { ... } }`
* **Errors:** `400` invalid preferences, `401` unauthorized, `404` `SESSION_NOT_FOUND`

### `GET /api/sessions/:id`
* **Auth:** Bearer Token
* **Output (`200`):** `{ "session": { ... }, "versions": [ ... ] }`
* **Errors:** `401` unauthorized, `404` `SESSION_NOT_FOUND`

### `POST /api/sessions/:id/versions`
* **Auth:** Bearer Token (room size, doors, and windows are always loaded from DB).
* **Input:** `{ "layout2d": { "furniture": [ ... ] }, "parentVersionId": "uuid (optional)" }`
* **Output (`201`):** `{ "version": { ... }, "validation": { "valid": boolean, "errors": [], "item_count": number } }`
* **Errors:** `400` missing `layout2d`, `401` unauthorized, `404` `SESSION_NOT_FOUND`, `422` `LAYOUT_SCHEMA_INVALID`

### `POST /api/sessions/:id/generate`
* **Auth:** Bearer Token (checks `organisations.is_active` and `tokens_used < token_limit`; saves token usage & cost).
* **Input:** `{ "useMock": boolean (optional) }`
* **Output (`201`):** `{ "version": { ... }, "tokens": { "input", "output", "total" }, "estimatedCostUsd": number, "attempts": number }`
* **Errors:** `401` unauthorized, `403` `ORGANISATION_INACTIVE`, `404` `SESSION_NOT_FOUND`, `429` `TOKEN_LIMIT_EXCEEDED`, `503` `AI_SERVICE_UNAVAILABLE` / `AI_PROVIDER_ERROR`

### `POST /api/sessions/:id/versions/:versionId/approve`
* **Auth:** Bearer Token
* **Output (`200`):** `{ "approved": true, "versionId": "..." }`
* **Errors:** `400` `CANNOT_APPROVE_INVALID_LAYOUT`, `401` unauthorized, `404` `VERSION_NOT_FOUND`

### `POST /api/sessions/:id/versions/:versionId/revise`
* **Auth:** Bearer Token (creates child version with `parent_version_id`; uses DB room/openings).
* **Input:** `{ "layout2d": { "furniture": [ ... ] }, "changeNote": "string (optional)" }`
* **Output (`201`):** `{ "version": { ... }, "validation": { ... } }`
* **Errors:** `400` missing `layout2d`, `401` unauthorized, `404` `PARENT_VERSION_NOT_FOUND`, `422` `LAYOUT_SCHEMA_INVALID`

### `POST /api/sessions/:id/versions/:versionId/revise-text`
* **Auth:** Bearer Token (checks `organisations.is_active` and `tokens_used < token_limit`; saves token usage & cost and writes audit log).
* **Input:** `{ "instruction": "string", "useMock": boolean (optional) }`
* **Output (`201`):** `{ "version": { ... }, "tokens": { "input", "output", "total" }, "estimatedCostUsd": number }`
* **Errors:** `400` missing `instruction`, `401` unauthorized, `403` `ORGANISATION_INACTIVE`, `404` `PARENT_VERSION_NOT_FOUND`, `429` `TOKEN_LIMIT_EXCEEDED`, `503` `AI_SERVICE_UNAVAILABLE` / `AI_PROVIDER_ERROR`

### `GET /api/sessions/:id/compare?v1=<uuid>&v2=<uuid>`
* **Auth:** Bearer Token
* **Output (`200`):** `{ "baseVersion": { ... }, "revisedVersion": { ... } }`
* **Errors:** `400` missing `v1`/`v2`, `401` unauthorized, `404` `VERSIONS_NOT_FOUND`

---

## 6. Renders (`/api/renders`)

### `POST /api/renders/queue`
* **Auth:** Bearer Token (requires approved version; idempotent via `idempotencyKey`).
* **Input:** `{ "versionId": "uuid", "idempotencyKey": "string (optional)" }`
* **Output (`201` or `200` if deduplicated):** `{ "job": { "id", "version_id", "idempotency_key", "status", "retry_count", "created_at" }, "deduplicated": boolean }`
* **Errors:** `400` missing `versionId` / `VERSION_NOT_APPROVED_FOR_RENDER`, `401` unauthorized, `404` `VERSION_NOT_FOUND`

### `GET /api/renders/session/:sessionId`
* **Auth:** Bearer Token
* **Output (`200`):** `{ "jobs": [ { "id", "version_id", "status", "retry_count", "output_360_keys", "thumbnail_key", "glb_key", "walkthrough_meta_json", "estimated_cost_usd", "error_message", "created_at", "updated_at" } ] }`

### `GET /api/renders/:id`
* **Auth:** Bearer Token (exempt from global rate limit so polling is safe)
* **Output (`200`):** `{ "job": { "id", "version_id", "status", "retry_count", "output_360_keys", "thumbnail_key", "glb_key", "walkthrough_meta_json", "estimated_cost_usd", "error_message", "created_at", "updated_at" } }`
* **Errors:** `401` unauthorized, `404` `JOB_NOT_FOUND`

#### Builder 3D Walkthrough Preview Flow
1. Poll `GET /api/renders/:id` until `job.status === "completed"` and `job.glb_key` is present.
2. Request a short-lived signed URL: `GET /api/uploads/signed-url?key=<encodeURIComponent(job.glb_key)>`.
3. Fetch the `.glb` binary from `signedUrl` with `Authorization: Bearer <jwt_token>` (`Content-Type: model/gltf-binary`, `Cross-Origin-Resource-Policy: cross-origin`).
4. Load into Three.js (`GLTFLoader` + `DRACOLoader`) using `job.walkthrough_meta_json` for spawn, eye height (`1.6` m), and collision boxes.

#### `walkthrough_meta_json` / `walkthroughMeta` Contract
```json
{
  "units": "metres",
  "axes": {
    "gltfRight": "+X",
    "gltfUp": "+Y",
    "gltfForward": "-Z",
    "roomToGltf": "gltfX = roomX, gltfY = roomZ, gltfZ = -roomY"
  },
  "eyeHeight": 1.6,
  "roomName": "Living Room",
  "bounds": { "length": 4.267, "width": 3.658, "height": 3.048 },
  "rooms": [{ "name": "Living Room", "areaSqM": 15.608, "bounds": { "minX": 0.0, "maxX": 4.267, "minY": 0.0, "maxY": 3.658 } }],
  "spawn": { "x": 0.762, "y": 0.8, "z": 1.6 },
  "lightingSetup": "Warm",
  "doorways": [{ "id": "d1", "wall": "south", "minX": 0.305, "maxX": 1.219, "minY": -0.2, "maxY": 0.2 }],
  "colliders": [{ "id": "f1", "name": "3-Seater Sofa", "kind": "furniture|wall", "minX": 1.219, "maxX": 2.896, "minY": 0.152, "maxY": 1.067 }]
}
```

---

## 7. Customer Share Links (`/api/shares`)

### `GET /api/shares/session/:sessionId`
* **Auth:** Bearer Token
* **Output (`200`):** `{ "shares": [ { "id", "session_id", "version_id", "expires_at", "revoked_at", "created_at" } ] }`

### `POST /api/shares`
* **Auth:** Bearer Token (only approved versions can be shared).
* **Input:** `{ "sessionId": "uuid", "versionId": "uuid", "expiresInHours": number (default 168) }`
* **Output (`201`):** `{ "share": { "id", "session_id", "version_id", "expires_at", "created_at" }, "shareToken": "hex" }`
* **Errors:** `400` missing fields / `VERSION_NOT_APPROVED_FOR_SHARING`, `401` unauthorized, `404` `VERSION_NOT_FOUND`

### `GET /api/shares/:token`
* **Auth:** Public (customer view without login; read-only, returns no builder/organisation/buyer PII).
* **Output (`200`):** `{ "room": { ... }, "versionNumber": number, "layout2d": { ... }, "render": { ..., "imageUrls": [ "/api/shares/:token/assets?key=..." ], "thumbnailUrl": "...", "glbUrl": "/api/shares/:token/assets?key=...", "walkthroughMeta": { ... } } }`
* **Errors:** `400` `INVALID_SHARE_TOKEN`, `403` `VERSION_NOT_APPROVED_FOR_SHARING` / `SHARE_LINK_REVOKED`, `404` `SHARE_LINK_NOT_FOUND`, `410` `SHARE_LINK_EXPIRED`

### `GET /api/shares/:token/assets?key=<storageKey>`
* **Auth:** Public (serves **only** completed render images or `.glb` belonging to the valid, unexpired, unrevoked, approved share link; sets `Cross-Origin-Resource-Policy: cross-origin` and `model/gltf-binary` for `.glb`).
* **Output (`200`):** Binary image or glTF binary (`.glb`) file.
* **Errors:** `400` `INVALID_SHARE_TOKEN` / missing/invalid `key`, `403` `VERSION_NOT_APPROVED_FOR_SHARING` / `SHARE_LINK_REVOKED` / `ASSET_NOT_IN_SHARE`, `404` `SHARE_LINK_NOT_FOUND` / `RENDER_NOT_FOUND` / `FILE_NOT_FOUND`, `410` `SHARE_LINK_EXPIRED`

### `POST /api/shares/:id/revoke`
* **Auth:** Bearer Token
* **Output (`200`):** `{ "revoked": true, "share": { "id", "revoked_at" } }`
* **Errors:** `401` unauthorized, `404` `SHARE_LINK_NOT_FOUND_OR_ALREADY_REVOKED`

---

## 8. Private Uploads & Signed Files (`/api/uploads`)

### `POST /api/uploads/rooms/:roomId`
* **Auth:** Bearer Token
* **Input:** `{ "kind": "floor_plan|photo", "mimeType": "image/png|image/jpeg|image/webp|application/pdf", "dataBase64": "string" }`
* **Output (`201`):** `{ "storageKey": "rooms/...", "signedUrl": "/api/uploads/file?...", "room": { ... } }`
* **Errors:** `400` `INVALID_ROOM_ID` / `INVALID_FILE_TYPE` / missing fields, `401` unauthorized, `404` `ROOM_NOT_FOUND`

### `GET /api/uploads/signed-url?key=<storageKey>`
* **Auth:** Bearer Token (verifies organisation ownership of room or render key).
* **Output (`200`):** `{ "signedUrl": "/api/uploads/file?key=...&expires=...&sig=..." }`
* **Errors:** `400` `INVALID_STORAGE_KEY`, `401` unauthorized, `404` `FILE_NOT_FOUND`

### `GET /api/uploads/file?key=...&expires=...&sig=...`
* **Auth:** Bearer Token + valid HMAC signature + unexpired timestamp.
* **Output (`200`):** Binary file.
* **Errors:** `400` `MISSING_SIGNED_PARAMETERS`, `401` unauthorized, `403` `SIGNED_URL_EXPIRED` / `INVALID_SIGNATURE`, `404` `FILE_NOT_FOUND`

---

## 9. Catalogue (`/api/catalogue`)

### `GET /api/catalogue?category=...&theme=...`
* **Auth:** Bearer Token
* **Output (`200`):** `{ "items": [ { "id", "category", "name", "theme", "dimensions_json", "asset_key", "price_band" } ] }`

### `POST /api/catalogue`
* **Auth:** Bearer Token (defaults to `approval_status = 'pending'`).
* **Input:** `{ "category", "name", "theme", "dimensions", "assetKey", "licenceType", "priceBand" }`
* **Output (`201`):** `{ "item": { ... } }`

---

## 10. Admin Panel (`/api/admin`, requires `admin` role)

* `GET /api/admin/dashboard` → `{ "users", "organisations", "totalTokensUsed", "failedJobs", "completedJobs", "totalCostUsd" }`
* `GET /api/admin/organisations` → `{ "organisations": [ ... ] }`
* `PATCH /api/admin/organisations/:id/limits` → Input: `{ "tokenLimit", "isActive" }` → `{ "organisation": { ... } }`
* `GET /api/admin/render-jobs?status=...` → `{ "jobs": [ ... ] }`
* `POST /api/admin/render-jobs/:id/retry` → `{ "retried": true, "job": { ... } }`
* `GET /api/admin/catalogue?status=...` → `{ "items": [ ... ] }`
* `PATCH /api/admin/catalogue/:id/approval` → Input: `{ "approvalStatus": "approved|rejected" }` → `{ "item": { ... } }`

---

## 11. Python FastAPI Agent Service (`http://localhost:8000`)

* `GET /health` → `{ "status": "ok", "service": "spacereviz-agent" }`
* `POST /validate-layout` → Input: `Layout2D` → `{ "valid": boolean, "errors": [], "item_count": number }` (`422` on schema error)
* `POST /generate-layout` → Input: `{ "room", "openings", "preferences", "max_attempts", "use_mock" }` → `{ "success", "layout_2d", "validation_errors", "attempts", "tokens_input", "tokens_output", "estimated_cost_usd", "model_version", "prompt_version", "error" }` (`503` on `AI_PROVIDER_ERROR`)
* `POST /revise-layout` → Input: `{ "parent_layout", "instruction", "use_mock" }` → `{ "success", "layout_2d", "validation_errors", "tokens_input", "tokens_output", "estimated_cost_usd", "model_version", "prompt_version", "error" }` (`503` on `AI_PROVIDER_ERROR`)
