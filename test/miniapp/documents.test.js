import test from "node:test";
import assert from "node:assert/strict";
import { renderDocuments } from "../../miniapp/js/screens/documents.js";

test("documents screen shows an empty state and an add action", () => {
  const html = renderDocuments({ vehicle: { brand: "Mitsubishi", model: "Pajero" }, documents: [] });
  assert.match(html, /Документы пока не добавлены/);
  assert.match(html, /data-document-action="add"/);
  assert.match(html, /Mitsubishi Pajero/);
});

test("documents screen renders expiry, notes, and actions for each document", () => {
  const html = renderDocuments({
    vehicle: { brand: "Mitsubishi", model: "Pajero" },
    documents: [{
      id: 17,
      document_type: "🛡️ Страховка",
      expiry_date: "2099-03-15",
      notes: "Полис <номер>"
    }]
  });
  assert.match(html, /Страховка/);
  assert.match(html, /15\.03\.2099/);
  assert.match(html, /Полис &lt;номер&gt;/);
  assert.match(html, /data-document-action="edit" data-document-id="17"/);
  assert.match(html, /data-document-action="history" data-document-id="17"/);
  assert.match(html, /data-document-action="delete" data-document-id="17"/);
});
