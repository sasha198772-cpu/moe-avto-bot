function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function daysUntil(date) {
  const today = new Date(); const localToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((new Date(`${date}T00:00:00`) - localToday) / 86400000);
}
function getStatus(expiryDate) {
  if (!expiryDate) return { label: "📌 Без срока окончания", className: "" };
  const days = daysUntil(expiryDate);
  if (days < 0) return { label: "🔴 Срок истёк", className: "expired" };
  if (days <= 30) return { label: "🟡 Скоро закончится", className: "soon" };
  return { label: "🟢 Действует", className: "valid" };
}
export function renderDocuments(dashboard = {}) {
  const documents = Array.isArray(dashboard.documents) ? dashboard.documents : [];
  const vehicle = dashboard.vehicle || {};
  const vehicleName = [vehicle.brand, vehicle.model].filter(Boolean).join(" ") || "Выбранный автомобиль";
  const cards = documents.map((document) => {
    const status = getStatus(document.expiry_date);
    const expiry = document.expiry_date ? document.expiry_date.split("-").reverse().join(".") : "Без срока окончания";
    return `<article class="document-card">
      <div class="document-card-top"><div><h3>${escapeHtml(document.document_type)}</h3><p>Действует до: ${escapeHtml(expiry)}</p></div><span class="document-status ${status.className}">${status.label}</span></div>
      ${document.notes ? `<p>Примечание: ${escapeHtml(document.notes)}</p>` : ""}
      <div class="document-card-actions">
        <button type="button" data-document-action="edit" data-document-id="${Number(document.id)}">✏️ Изменить</button>
        <button type="button" data-document-action="history" data-document-id="${Number(document.id)}">📜 История</button>
        <button type="button" data-document-action="delete" data-document-id="${Number(document.id)}">🗑 Удалить</button>
      </div></article>`;
  }).join("");
  return `<section class="documents-screen">
    <div class="documents-heading"><div><p class="eyebrow">ДОКУМЕНТЫ АВТОМОБИЛЯ</p><h2>Мои документы</h2><p class="muted">${escapeHtml(vehicleName)}</p></div><span class="documents-count">${documents.length} <small>док.</small></span></div>
    ${documents.length ? `<div class="documents-list">${cards}</div>` : `<div class="documents-empty"><div class="empty-screen-icon">📋</div><strong>Документы пока не добавлены</strong><p>Добавь страховку, техосмотр, техпаспорт или водительское удостоверение. Мы будем следить за сроками.</p></div>`}
    <button type="button" class="document-add-button" data-document-action="add">＋ Добавить документ</button>
    <p class="notice">Напоминания приходят за 14 дней, за 3 дня и в день окончания срока.</p>
  </section>`;
}