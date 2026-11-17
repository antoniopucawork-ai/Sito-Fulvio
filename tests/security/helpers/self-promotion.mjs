import assert from "node:assert/strict";

export const assertCannotSelfPromote = async ({ call, userToken, serviceKey, userId }) => {
  const result = await call("/rest/v1/admin_users", userToken, {
    method: "POST", body: { user_id: userId },
  });
  assert.ok([401, 403].includes(result.status), "Autoattribuzione consentita: fermare il collaudo e ricreare l'ambiente sintetico");
  const membership = await call(`/rest/v1/admin_users?user_id=eq.${userId}&select=user_id`, serviceKey);
  assert.equal(membership.status, 200, "Impossibile verificare il ruolo dopo il tentativo");
  assert.deepEqual(membership.data, [], "Il tentativo ha modificato il ruolo della fixture");
  // Nessun DELETE di ripristino: il servizio non possiede quel privilegio.
};
