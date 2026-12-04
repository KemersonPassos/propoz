import { normalizeOptions } from './proposalOptions';
import { normalizePhotos, photoPublicUrl } from './proposalPhotos';
import { formatQtyUnit, isKitItem, normalizeComponents, normalizeTechSpecs } from './units';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateProposalPdfHtml(proposalData: any, profileData: any): string {
  const totalValue = Number(proposalData.total_value ?? proposalData.value ?? 0);
  const createdDate = proposalData.created_at
    ? new Date(proposalData.created_at).toLocaleDateString('pt-BR')
    : new Date().toLocaleDateString('pt-BR');
  const validity = escapeHtml(proposalData.validity || '7 dias');
  const rawCompanyName =
    profileData?.company_name?.trim() || profileData?.owner_name?.trim() || 'Minha Empresa';
  const companyName = escapeHtml(rawCompanyName);
  const rawOwnerName = profileData?.owner_name?.trim() || '';
  const ownerName = escapeHtml(rawOwnerName);
  const city = escapeHtml(profileData?.city || '');
  const logoUrl =
    typeof profileData?.logo_url === 'string' && /^https?:\/\//i.test(profileData.logo_url)
      ? escapeHtml(profileData.logo_url)
      : '';
  const phone = escapeHtml(profileData?.phone || '');
  const clientName = escapeHtml(proposalData.client_name || 'Cliente');
  const notes = escapeHtml(proposalData.notes || '');
  const executionTime = escapeHtml(proposalData.execution_time || '');
  const warranty = escapeHtml(proposalData.warranty || '');
  const paymentMethod = escapeHtml(proposalData.payment_method || '');
  const items: any[] = Array.isArray(proposalData.items) ? proposalData.items : [];
  const photos = normalizePhotos(proposalData.photos);
  const techSpecs = normalizeTechSpecs(proposalData.tech_specs);
  const options = normalizeOptions(proposalData.options);
  const chosenId = proposalData.chosen_option_id || null;

  const discountTotal = items.reduce((acc: number, item: any) => {
    const lt = (Number(item.price) || 0) * (Number(item.qty) || 1);
    return item.isDiscount || lt < 0 ? acc + Math.abs(lt) : acc;
  }, 0);

  const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2 });

  const subMeta = [
    rawOwnerName && rawOwnerName !== rawCompanyName ? ownerName : '',
    city,
  ]
    .filter(Boolean)
    .join(' · ');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Proposta — ${companyName}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700;800&family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet"/>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
    background: #F4F7FB;
    color: #0f172a;
    -webkit-font-smoothing: antialiased;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .tabular { font-variant-numeric: tabular-nums; }

  /* ── HEADER EXECUTIVE NAVY -> ROYAL ── */
  .header {
    background: #0D1626;
    background-image: linear-gradient(135deg, #0D1626 0%, #13347A 58%, #1A56DB 100%);
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    padding: 36px 28px 54px;
    position: relative;
  }
  .header-curve {
    position: absolute;
    bottom: 0; left: 0; right: 0;
    height: 28px;
    background: #F4F7FB;
    border-radius: 28px 28px 0 0;
  }

  .badge {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    border: 1px solid rgba(255,255,255,0.22);
    border-radius: 999px;
    padding: 5px 14px;
    font-size: 12px;
    font-weight: 700;
    color: #fff;
    margin-bottom: 22px;
    background: rgba(255,255,255,0.12);
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .badge-dot {
    width: 7px; height: 7px;
    border-radius: 50%;
    background: #4ade80;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .empresa-row {
    display: flex;
    align-items: center;
    gap: 16px;
    margin-bottom: 22px;
  }
  .logo-box {
    width: 56px; height: 56px;
    border-radius: 15px;
    background: rgba(255,255,255,0.14);
    border: 1.5px solid rgba(255,255,255,0.22);
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    flex-shrink: 0;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .logo-box img { width: 100%; height: 100%; object-fit: cover; }
  .logo-initials {
    font-family: 'Bricolage Grotesque', sans-serif;
    font-size: 22px;
    font-weight: 800;
    color: #fff;
  }
  .empresa-nome {
    font-family: 'Bricolage Grotesque', 'DM Sans', sans-serif;
    font-size: 20px;
    font-weight: 800;
    color: #fff;
    line-height: 1.2;
  }
  .empresa-sub {
    font-size: 13px;
    color: rgba(255,255,255,0.72);
    margin-top: 3px;
  }

  .para-label {
    font-size: 11px;
    font-weight: 700;
    color: rgba(255,255,255,0.6);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    margin-bottom: 4px;
  }
  .para-nome {
    font-family: 'Bricolage Grotesque', 'DM Sans', sans-serif;
    font-size: 28px;
    font-weight: 800;
    color: #fff;
    letter-spacing: -0.5px;
    line-height: 1.15;
  }

  .pills {
    display: flex;
    gap: 8px;
    margin-top: 16px;
    flex-wrap: wrap;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border: 1px solid rgba(255,255,255,0.2);
    border-radius: 999px;
    padding: 5px 12px;
    font-size: 12px;
    color: rgba(255,255,255,0.88);
    font-weight: 500;
    background: rgba(255,255,255,0.1);
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  /* ── BODY ── */
  .body { padding: 4px 28px 40px; max-width: 720px; margin: 0 auto; }

  /* ── CARD ── */
  .card {
    background: #fff;
    border-radius: 18px;
    border: 1px solid #E8EEF5;
    box-shadow: 0 4px 18px rgba(13,22,38,0.045);
    overflow: hidden;
    margin-bottom: 14px;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    page-break-inside: avoid;
  }
  .card-title {
    font-size: 11px;
    font-weight: 800;
    color: #64748b;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    padding: 15px 20px 11px;
    border-bottom: 1px solid #F1F5F9;
    background: #fff;
  }

  /* ── ITENS ── */
  .item-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    padding: 14px 20px;
    border-bottom: 1px solid #F1F5F9;
    gap: 16px;
  }
  .item-row.discount {
    background: #fefce8;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .item-row:last-of-type { border-bottom: none; }
  .item-left { flex: 1; }
  .item-qty {
    display: inline-block;
    background: #F4F7FB;
    border: 1px solid #E8EEF5;
    color: #1A56DB;
    font-size: 10px;
    font-weight: 800;
    padding: 2px 8px;
    border-radius: 6px;
    margin-bottom: 5px;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .item-qty.discount-badge {
    background: #fef3c7;
    border-color: #fde68a;
    color: #92400e;
  }
  .item-name {
    font-size: 15px;
    font-weight: 600;
    color: #0f172a;
    line-height: 1.3;
  }
  .item-desc { font-size: 12px; color: #64748b; margin-top: 2px; }
  .opt-grid { display: flex; gap: 10px; padding: 0 20px 18px; }
  .opt { flex: 1; border: 1px solid #BFDBFE; border-radius: 10px; padding: 12px; page-break-inside: avoid; }
  .opt-rec { border: 2px solid #1A56DB; }
  .opt-chosen { background: #EFF6FF; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .opt-tag { display: inline-block; background: #1A56DB; color: #fff; font-size: 9px; font-weight: 800; letter-spacing: .06em; padding: 2px 6px; border-radius: 4px; margin-bottom: 6px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .opt-tag-chosen { background: #15803D; }
  .opt-label { font-size: 14px; font-weight: 800; color: #0f172a; }
  .opt-value { font-size: 17px; font-weight: 800; color: #1A56DB; margin-top: 2px; }
  .opt-items { margin: 8px 0 0; padding-left: 14px; font-size: 11px; color: #475569; line-height: 1.45; }
  .specs { padding: 0 20px 14px; }
  .spec-row { display: flex; justify-content: space-between; gap: 12px; padding: 7px 0; border-bottom: 1px solid #F1F5F9; font-size: 13px; }
  .spec-row:last-child { border-bottom: none; }
  .spec-label { color: #64748b; }
  .spec-value { color: #0f172a; font-weight: 600; text-align: right; }
  .photo-grid { display: flex; flex-wrap: wrap; gap: 10px; padding: 0 20px 18px; }
  .photo-cell { width: calc(25% - 8px); page-break-inside: avoid; }
  .photo-cell img { width: 100%; height: 90px; object-fit: cover; border-radius: 8px; border: 1px solid #E8EEF5; }
  .photo-caption { font-size: 10px; color: #475569; margin-top: 3px; line-height: 1.3; }
  .kit-list { margin: 6px 0 0 0; padding-left: 16px; font-size: 12px; color: #475569; line-height: 1.5; }
  .item-price {
    font-size: 15px;
    font-weight: 700;
    color: #0f172a;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .item-price.discount-val {
    color: #15803d;
    font-weight: 700;
  }

  /* ── TOTAL EXECUTIVO NAVY ── */
  .total-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 18px 20px;
    background: #0D1626;
    background-image: linear-gradient(135deg, #0D1626 0%, #162847 100%);
    color: #fff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .total-label { font-size: 11px; font-weight: 800; letter-spacing: 0.09em; text-transform: uppercase; color: rgba(255,255,255,0.68); }
  .total-discount { font-size: 11px; font-weight: 600; color: #86EFAC; margin-top: 3px; }
  .total-value {
    font-family: 'Bricolage Grotesque', 'DM Sans', sans-serif;
    font-size: 26px;
    font-weight: 800;
    color: #ffffff;
    letter-spacing: -0.5px;
    font-variant-numeric: tabular-nums;
  }

  /* ── OBSERVAÇÕES ── */
  .obs-box {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 16px 20px;
  }
  .obs-icon {
    width: 32px; height: 32px;
    flex-shrink: 0;
    background: #fffbeb;
    border: 1px solid #fde68a;
    border-radius: 9px;
    display: flex;
    align-items: center;
    justify-content: center;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .obs-label { font-size: 10px; font-weight: 800; color: #92400e; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 4px; }
  .obs-text { font-size: 13px; color: #78350f; line-height: 1.6; font-style: italic; white-space: pre-wrap; }

  /* ── CONDIÇÕES ── */
  .cond-grid { display: flex; flex-wrap: wrap; gap: 1px; background: #F1F5F9; }
  .cond-item { background: #fff; padding: 14px 20px; flex: 1; min-width: 45%; }
  .cond-item.full { min-width: 100%; width: 100%; }
  .cond-label { font-size: 10px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 4px; }
  .cond-val { font-size: 15px; font-weight: 600; color: #0f172a; }

  /* ── CONSULTOR ── */
  .vendor-card {
    background: #fff;
    border-radius: 18px;
    border: 1px solid #E8EEF5;
    box-shadow: 0 4px 18px rgba(13,22,38,0.045);
    padding: 16px 20px;
    margin-bottom: 14px;
    display: flex;
    align-items: center;
    gap: 14px;
    page-break-inside: avoid;
  }
  .vendor-avatar {
    width: 44px; height: 44px;
    border-radius: 12px;
    background: #EFF6FF;
    border: 1px solid #BFDBFE;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    font-weight: 800;
    color: #1A56DB;
    flex-shrink: 0;
    overflow: hidden;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .vendor-avatar img { width: 100%; height: 100%; object-fit: cover; }
  .vendor-name { font-size: 14px; font-weight: 700; color: #0f172a; }
  .vendor-meta { font-size: 12px; color: #64748b; margin-top: 4px; line-height: 1.6; }
  .vendor-meta-line { display: inline-flex; align-items: center; gap: 5px; margin-right: 12px; }

  /* ── FOOTER ── */
  .footer { text-align: center; padding: 20px; color: #64748b; font-size: 12px; }
  .footer strong { color: #1A56DB; font-weight: 800; }

  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    @page { size: A4; margin: 0; }
    .card { page-break-inside: avoid; }
    .vendor-card { page-break-inside: avoid; }
  }
</style>
</head>
<body>

<!-- HEADER -->
<div class="header">
  <div class="badge">
    <div class="badge-dot"></div>
    Proposta Comercial
  </div>

  <div class="empresa-row">
    <div class="logo-box">
      ${logoUrl
        ? `<img src="${logoUrl}" alt="Logo"/>`
        : `<span class="logo-initials">${escapeHtml(rawCompanyName.substring(0, 1).toUpperCase())}</span>`
      }
    </div>
    <div>
      <div class="empresa-nome">${companyName}</div>
      ${subMeta ? `<div class="empresa-sub">${subMeta}</div>` : ''}
    </div>
  </div>

  <div class="para-label">Proposta para</div>
  <div class="para-nome">${clientName}</div>

  <div class="pills">
    <div class="pill">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
      <span class="tabular">${escapeHtml(createdDate)}</span>
    </div>
    <div class="pill">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
      <span>Válida por ${validity}</span>
    </div>
  </div>

  <div class="header-curve"></div>
</div>

<!-- BODY -->
<div class="body">

  <!-- OPÇÕES -->
  ${options.length > 0 ? `
  <div class="card">
    <div class="card-title">${chosenId ? 'Opções oferecidas' : 'Opções para você escolher'}</div>
    <div class="opt-grid">
      ${options.map((o) => {
        const lines = o.items.filter((it: any) => !(it?.isDiscount || Number(it?.price) < 0));
        const isChosen = chosenId === o.id;
        return `
      <div class="opt${o.recommended ? ' opt-rec' : ''}${isChosen ? ' opt-chosen' : ''}">
        ${isChosen ? '<div class="opt-tag opt-tag-chosen">ESCOLHIDA</div>' : o.recommended ? '<div class="opt-tag">RECOMENDADO</div>' : ''}
        <div class="opt-label">${escapeHtml(o.label)}</div>
        <div class="opt-value tabular">R$ ${fmtBRL(o.value)}</div>
        <ul class="opt-items">${lines.map((it: any) => `<li>${escapeHtml(formatQtyUnit(it.qty, it.unit))} · ${escapeHtml(it.name)}</li>`).join('')}</ul>
      </div>`;
      }).join('')}
    </div>
  </div>
  ` : ''}

  <!-- SERVIÇOS E MATERIAIS -->
  <div class="card">
    <div class="card-title">Serviços e Materiais</div>
    ${items.map((item: any) => {
      const qty = Number(item.qty) || 1;
      const lineTotal = (Number(item.price) || 0) * qty;
      const isDisc = Boolean(item.isDiscount || lineTotal < 0);
      return `
    <div class="item-row${isDisc ? ' discount' : ''}">
      <div class="item-left">
        <div class="item-qty tabular${isDisc ? ' discount-badge' : ''}">${isDisc ? 'DESCONTO' : `${isKitItem(item) ? 'KIT · ' : ''}${escapeHtml(formatQtyUnit(qty, item.unit))}`}</div>
        <div class="item-name">${escapeHtml(item.name)}</div>
        ${item.desc ? `<div class="item-desc">${escapeHtml(item.desc)}</div>` : ''}
        ${!isDisc && isKitItem(item) ? `<ul class="kit-list">${normalizeComponents(item.components)
          .map((c) => `<li>${escapeHtml(formatQtyUnit(c.qty * qty, c.unit))} — ${escapeHtml(c.name)}</li>`)
          .join('')}</ul>` : ''}
      </div>
      <div class="item-price${isDisc ? ' discount-val' : ''}">${isDisc ? `- R$ ${fmtBRL(Math.abs(lineTotal))}` : `R$ ${fmtBRL(lineTotal)}`}</div>
    </div>`;
    }).join('')}
    <div class="total-row">
      <div>
        <div class="total-label">Investimento Total</div>
        ${discountTotal > 0 ? `<div class="total-discount tabular">Economia aplicada: R$ ${fmtBRL(discountTotal)}</div>` : ''}
      </div>
      <div class="total-value">R$ ${fmtBRL(totalValue)}</div>
    </div>
  </div>

  <!-- DETALHES TÉCNICOS -->
  ${techSpecs.length > 0 ? `
  <div class="card">
    <div class="card-title">Detalhes técnicos</div>
    <div class="specs">
      ${techSpecs.map((t) => `<div class="spec-row"><span class="spec-label">${escapeHtml(t.label)}</span><span class="spec-value">${escapeHtml(t.value)}</span></div>`).join('')}
    </div>
  </div>
  ` : ''}

  <!-- FOTOS DO LOCAL -->
  ${photos.length > 0 ? `
  <div class="card">
    <div class="card-title">Fotos do local</div>
    <div class="photo-grid">
      ${photos.map((p) => `
      <div class="photo-cell">
        <img src="${escapeHtml(photoPublicUrl(p.path))}" alt="" />
        ${p.caption ? `<div class="photo-caption">${escapeHtml(p.caption)}</div>` : ''}
      </div>`).join('')}
    </div>
  </div>
  ` : ''}

  <!-- OBSERVAÇÕES -->
  ${notes.trim() !== '' ? `
  <div class="card">
    <div class="obs-box">
      <div class="obs-icon">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#D97706" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
      </div>
      <div>
        <div class="obs-label">Observações</div>
        <div class="obs-text">${notes}</div>
      </div>
    </div>
  </div>
  ` : ''}

  <!-- CONDIÇÕES -->
  ${(executionTime || warranty || paymentMethod) ? `
  <div class="card">
    <div class="card-title">Condições Comerciais</div>
    <div class="cond-grid">
      ${executionTime ? `
      <div class="cond-item">
        <div class="cond-label">Execução</div>
        <div class="cond-val">${executionTime}</div>
      </div>` : ''}
      ${warranty ? `
      <div class="cond-item">
        <div class="cond-label">Garantia</div>
        <div class="cond-val">${warranty}</div>
      </div>` : ''}
      ${paymentMethod ? `
      <div class="cond-item full">
        <div class="cond-label">Forma de Pagamento</div>
        <div class="cond-val">${paymentMethod}</div>
      </div>` : ''}
    </div>
  </div>
  ` : ''}

  <!-- DADOS DO CONSULTOR -->
  ${(ownerName || phone || city) ? `
  <div class="vendor-card">
    <div class="vendor-avatar">
      ${logoUrl
        ? `<img src="${logoUrl}" alt="logo"/>`
        : escapeHtml(rawCompanyName.substring(0, 1).toUpperCase())
      }
    </div>
    <div>
      <div class="vendor-name">${ownerName || companyName}</div>
      <div class="vendor-meta">
        ${phone ? `<span class="vendor-meta-line"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#64748b" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>${phone}</span>` : ''}
        ${city ? `<span class="vendor-meta-line"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#64748b" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>${city}</span>` : ''}
      </div>
    </div>
  </div>
  ` : ''}

  <!-- RODAPÉ -->
  <div class="footer">
    Proposta gerada com <strong>Propoz</strong> · propoz.pages.dev
  </div>

</div>
</body>
</html>`;
}
