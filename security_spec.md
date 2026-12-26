# Security Spec — RotaLivre Firestore

## 1. Data Invariants
1. **Default-Deny**: Qualquer caminho fora de `/users/{userId}`, `/users/{userId}/favorites/{slotId}` e `/users/{userId}/trips/{tripId}` é negado.
2. **PII Isolation**: `/users/{userId}` contém `email` e só pode ser lido ou alterado pelo próprio usuário autenticado (`request.auth.uid == userId`). Nenhuma listagem global (`allow list: if false`) existe em `/users`.
3. **Email Verification**: Todas as gravações exigem `request.auth.token.email_verified == true`.
4. **Master Gate**: Subcoleções `favorites` e `trips` exigem dono autenticado e existência do documento pai `/users/{userId}` (em `create`).
5. **Strict Keys & Types**: Nenhum campo fantasma (`isAdmin`, `role`, etc.) é aceito graças a `keys().hasAll(...) && keys().hasOnly(...)` em `create` e `affectedKeys().hasOnly(...)` em `update`.
6. **Immutability & Server Time**: `uid`, `ownerId` e `createdAt` são imutáveis; `createdAt` e `updatedAt` exigem `request.time`.
7. **Path Hardening**: Todos os IDs (`userId`, `tripId`) passam por `isValidId()` (`^[a-zA-Z0-9_-]+$`, `<= 128`), e `slotId` aceita apenas `'casa'` ou `'trabalho'`.

## 2. "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Shadow Admin Field on Create**: `POST /users/u1` with `{ ..., isAdmin: true }` → rejected by `hasOnly(...)`.
2. **Cross-User Profile Read (PII Leak)**: `GET /users/u2` as `u1` → rejected by `isOwner(userId)`.
3. **Users Collection Scrape**: `LIST /users` as `u1` → rejected by `allow list: if false`.
4. **Spoofed Owner on Favorite**: `CREATE /users/u1/favorites/casa` with `ownerId: "u2"` → rejected by `ownerId == request.auth.uid`.
5. **Invalid Favorite Slot ID**: `CREATE /users/u1/favorites/hacked` → rejected by `slotId in ['casa', 'trabalho']`.
6. **Unverified Email Write**: `CREATE /users/u1` with `email_verified: false` → rejected by `isVerifiedUser()`.
7. **Mutate Immutable `createdAt`**: `UPDATE /users/u1` changing `createdAt` → rejected by `affectedKeys().hasOnly(...)` and equality check.
8. **Fake Future Timestamp**: `CREATE /users/u1/trips/t1` with client `createdAt` != `request.time` → rejected by `== request.time`.
9. **Oversized Poisoned String**: `CREATE /users/u1/trips/t1` with `destinationLabel` of 2,000 chars → rejected by `.size() <= 160`.
10. **Invalid Vehicle Enum**: `UPDATE /users/u1` with `vehicleType: "aviao"` → rejected by allowlist.
11. **Out-of-Range Coordinates**: `CREATE /users/u1/favorites/casa` with `lat: 999` → rejected by `lat >= -90 && lat <= 90`.
12. **Trip Read by Non-Owner**: `LIST /users/u2/trips` as `u1` → rejected by `isOwner(userId) && resource.data.ownerId == request.auth.uid`.
