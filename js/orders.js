import { apiFetch } from './api.js';
import { CONFIG } from './config.js';

function formatCurrency(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '$0.00';
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'USD'
  }).format(value);
}

function formatDate(isoDate) {
  if (!isoDate) return '-';
  return new Date(isoDate).toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'short',
    day: '2-digit'
  });
}

function hasHtmlTags(value) {
  return typeof value === 'string' && /[<>]/.test(value);
}

export async function renderOrdersView(container, role, showToast) {
  container.replaceChildren();

  const isStaff = role === 'Empleado' || role === 'Admin';

  const wrapper = document.createElement('section');
  wrapper.className = 'card';
  wrapper.innerHTML = `
    <div class="section-header">
      <h2>Ventas y Órdenes</h2>
      <button type="button" id="btn-toggle-new-order">+ Nueva Orden</button>
    </div>

    <form id="new-order-form" class="crud-form hidden" novalidate>
      <h3>Registrar Nueva Orden</h3>
      <div id="order-form-alert" class="hint" role="alert" style="margin-bottom: 0.75rem;"></div>
      <div class="form-grid">
        ${isStaff ? `
          <label>Cliente *
            <select name="customerId" id="order-customer" required>
              <option value="">-- Selecciona un cliente --</option>
            </select>
            <small class="field-error" data-field="CustomerId" style="color: #b91c1c; display: block;"></small>
          </label>
        ` : ''}
        <label>Paquetería (ShipVia)
          <select name="shipVia" id="order-shipper">
            <option value="">-- Sin paquetería --</option>
          </select>
          <small class="field-error" data-field="ShipVia" style="color: #b91c1c; display: block;"></small>
        </label>
        <label>Dirección de envío (máx. 60)
          <input type="text" name="shipAddress" maxlength="60" placeholder="Calle y número" />
          <small class="field-error" data-field="ShipAddress" style="color: #b91c1c; display: block;"></small>
        </label>
        <label>Ciudad de envío (máx. 15)
          <input type="text" name="shipCity" maxlength="15" />
          <small class="field-error" data-field="ShipCity" style="color: #b91c1c; display: block;"></small>
        </label>
        <label>País de envío (máx. 15)
          <input type="text" name="shipCountry" maxlength="15" />
          <small class="field-error" data-field="ShipCountry" style="color: #b91c1c; display: block;"></small>
        </label>
      </div>

      <div class="order-items-box">
        <div class="section-header">
          <h4>Productos de la orden (máx. 50)</h4>
          <button type="button" id="btn-add-order-item" class="btn-small btn-secondary">+ Agregar producto</button>
        </div>
        <div id="order-items-list"></div>
        <p class="order-estimated-total" id="order-estimated-total">Subtotal estimado: $0.00</p>
      </div>

      <div class="form-actions">
        <button type="submit" id="btn-submit-order">Confirmar Orden</button>
        <button type="button" id="btn-cancel-order" class="btn-secondary">Cancelar</button>
      </div>
    </form>

    <form id="orders-filter-form" class="toolbar-form">
      ${isStaff ? `<input type="text" id="filter-customer-id" placeholder="ID Cliente (ej. ALFKI)" maxlength="5" />` : ''}
      <label class="inline-date">Desde: <input type="date" id="filter-from" /></label>
      <label class="inline-date">Hasta: <input type="date" id="filter-to" /></label>
      <button type="submit">Filtrar</button>
      <button type="button" id="btn-clear-orders-filter" class="btn-secondary">Limpiar</button>
    </form>

    <p class="hint" id="orders-status"></p>

    <div class="table-responsive">
      <table class="data-table">
        <thead>
          <tr>
            <th>Orden #</th>
            ${isStaff ? '<th>Cliente</th>' : ''}
            <th>Fecha</th>
            <th>Subtotal</th>
            <th>Envío</th>
            <th>Total</th>
            <th>Detalle</th>
          </tr>
        </thead>
        <tbody id="orders-tbody"></tbody>
      </table>
    </div>

    <div class="pagination-bar" id="orders-pagination"></div>

    <div id="order-detail-panel" class="crud-form hidden" style="margin-top: 1.5rem;"></div>
  `;

  container.appendChild(wrapper);

  const newOrderForm = document.getElementById('new-order-form');
  const formAlertEl = document.getElementById('order-form-alert');
  const itemsList = document.getElementById('order-items-list');
  const estimatedTotalEl = document.getElementById('order-estimated-total');
  const ordersTbody = document.getElementById('orders-tbody');
  const ordersStatus = document.getElementById('orders-status');
  const ordersPagination = document.getElementById('orders-pagination');
  const detailPanel = document.getElementById('order-detail-panel');
  const btnSubmitOrder = document.getElementById('btn-submit-order');

  let catalogProducts = [];
  let catalogMap = new Map();
  let shippersList = [];
  let customersList = [];
  let currentOffset = 0;
  let isSubmittingOrder = false;
  let cooldownTimer = null;
  const pageSize = 15;

  function setFormAlert(message = '', isError = true) {
    formAlertEl.textContent = message;
    formAlertEl.style.color = isError ? '#b91c1c' : '#15803d';
  }

  function clearFieldErrors() {
    newOrderForm.querySelectorAll('.field-error').forEach((el) => {
      el.textContent = '';
    });
    itemsList.querySelectorAll('.row-error').forEach((el) => {
      el.textContent = '';
    });
  }

  function applyFieldErrors(errors) {
    if (!errors || typeof errors !== 'object') return;
    Object.entries(errors).forEach(([key, msgs]) => {
      const text = Array.isArray(msgs) ? msgs.join(' ') : String(msgs);
      const itemMatch = key.match(/^Items\[(\d+)\]/i);
      if (itemMatch) {
        const idx = Number(itemMatch[1]);
        const row = itemsList.children[idx];
        const rowErr = row?.querySelector('.row-error');
        if (rowErr) rowErr.textContent = text;
        return;
      }
      const target = newOrderForm.querySelector(`.field-error[data-field="${key}"]`) ||
        Array.from(newOrderForm.querySelectorAll('.field-error')).find(
          (el) => el.dataset.field?.toLowerCase() === key.toLowerCase()
        );
      if (target) {
        target.textContent = text;
      }
    });
  }

  function recalculateTotal() {
    let sum = 0;
    itemsList.querySelectorAll('.order-item-row').forEach((row) => {
      const select = row.querySelector('select');
      const qtyInput = row.querySelector('input[type="number"]');
      const prodId = Number(select.value);
      const qty = Number(qtyInput.value);
      const prod = catalogMap.get(prodId);
      if (prod && !prod.discontinued && Number.isFinite(Number(prod.unitPrice)) && Number.isInteger(qty) && qty > 0) {
        sum += Number(prod.unitPrice) * qty;
      }
    });
    estimatedTotalEl.textContent = `Subtotal estimado: ${formatCurrency(sum)}`;
  }

  function populateProductSelect(select, selectedId = '') {
    select.replaceChildren();
    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = '-- Selecciona producto --';
    select.appendChild(defaultOpt);

    catalogProducts.forEach((p) => {
      const stock = Number(p.unitsInStock ?? 0);
      const isUnavailable = Boolean(p.discontinued) || stock <= 0;
      const opt = document.createElement('option');
      opt.value = p.productId;
      opt.disabled = isUnavailable;
      const statusTag = p.discontinued ? 'DESCONTINUADO' : stock <= 0 ? 'Sin stock' : `Stock: ${stock}`;
      opt.textContent = `${p.productName} (${formatCurrency(p.unitPrice)} | ${statusTag})`;
      if (String(p.productId) === String(selectedId)) {
        opt.selected = true;
      }
      select.appendChild(opt);
    });
  }

  function updateRowStockConstraints(row) {
    const select = row.querySelector('select');
    const qtyInput = row.querySelector('input[type="number"]');
    const stockHint = row.querySelector('.row-stock-hint');
    const rowErr = row.querySelector('.row-error');
    const prodId = Number(select.value);
    const prod = catalogMap.get(prodId);

    rowErr.textContent = '';

    if (!prod) {
      qtyInput.min = '1';
      qtyInput.max = '32767';
      qtyInput.disabled = false;
      stockHint.textContent = '';
      return;
    }

    const stock = Number(prod.unitsInStock ?? 0);
    if (prod.discontinued) {
      qtyInput.disabled = true;
      stockHint.textContent = 'Producto descontinuado';
      rowErr.textContent = 'Este producto está descontinuado; quítalo del carrito.';
      return;
    }

    if (stock <= 0) {
      qtyInput.disabled = true;
      qtyInput.max = '0';
      stockHint.textContent = 'Sin stock disponible';
      rowErr.textContent = 'Stock agotado (0 disponibles).';
      return;
    }

    const maxAllowed = Math.min(stock, 32767);
    qtyInput.disabled = false;
    qtyInput.min = '1';
    qtyInput.max = String(maxAllowed);
    stockHint.textContent = `Disp: ${stock}`;

    const currentQty = Number(qtyInput.value);
    if (Number.isFinite(currentQty) && currentQty > maxAllowed) {
      qtyInput.value = String(maxAllowed);
      rowErr.textContent = `Cantidad ajustada al stock disponible (${maxAllowed}).`;
    }
  }

  function addOrderItemRow(selectedProductId = '', initialQty = 1) {
    if (itemsList.children.length >= 50) {
      showToast('Máximo 50 productos distintos por orden.', 'error');
      return;
    }

    const row = document.createElement('div');
    row.className = 'order-item-row';
    row.style.flexWrap = 'wrap';

    const select = document.createElement('select');
    select.required = true;
    populateProductSelect(select, selectedProductId);

    const qtyInput = document.createElement('input');
    qtyInput.type = 'number';
    qtyInput.min = '1';
    qtyInput.max = '32767';
    qtyInput.step = '1';
    qtyInput.value = String(initialQty);
    qtyInput.required = true;
    qtyInput.placeholder = 'Cant.';

    const stockHint = document.createElement('span');
    stockHint.className = 'hint row-stock-hint';
    stockHint.style.minWidth = '75px';

    const btnRemove = document.createElement('button');
    btnRemove.type = 'button';
    btnRemove.className = 'btn-small btn-danger';
    btnRemove.textContent = 'Quitar';
    btnRemove.addEventListener('click', () => {
      if (itemsList.children.length > 1) {
        row.remove();
        recalculateTotal();
      } else {
        showToast('La orden debe tener al menos un producto.', 'error');
      }
    });

    const rowErr = document.createElement('small');
    rowErr.className = 'row-error';
    rowErr.style.cssText = 'color: #b91c1c; width: 100%; display: block;';

    select.addEventListener('change', () => {
      updateRowStockConstraints(row);
      recalculateTotal();
    });

    qtyInput.addEventListener('input', () => {
      const prod = catalogMap.get(Number(select.value));
      const maxAllowed = prod ? Math.min(Number(prod.unitsInStock ?? 0), 32767) : 32767;
      const val = Number(qtyInput.value);
      if (maxAllowed > 0 && val > maxAllowed) {
        qtyInput.value = String(maxAllowed);
        rowErr.textContent = `No puedes superar el stock conocido (${maxAllowed}).`;
      } else {
        rowErr.textContent = '';
      }
      recalculateTotal();
    });

    row.append(select, qtyInput, stockHint, btnRemove, rowErr);
    itemsList.appendChild(row);
    updateRowStockConstraints(row);
    recalculateTotal();
  }

  function syncExistingCartRowsWithCatalog() {
    const rows = Array.from(itemsList.querySelectorAll('.order-item-row'));
    rows.forEach((row) => {
      const select = row.querySelector('select');
      const currentProdId = select.value;
      populateProductSelect(select, currentProdId);
      updateRowStockConstraints(row);
    });
    recalculateTotal();
  }

  async function loadFormCatalogs({ preserveCart = false } = {}) {
    try {
      const requests = [
        apiFetch('/api/productos?limit=100&offset=0'),
        apiFetch('/api/shippers')
      ];
      if (isStaff) {
        requests.push(apiFetch('/api/clientes?limit=100&offset=0'));
      }

      const [products, shippers, customers] = await Promise.all(requests);

      catalogProducts = Array.isArray(products) ? products : (products?.items || []);
      catalogMap = new Map(catalogProducts.map((p) => [Number(p.productId), p]));
      shippersList = Array.isArray(shippers) ? shippers : [];

      const shipperSelect = document.getElementById('order-shipper');
      const prevShipper = shipperSelect.value;
      shipperSelect.replaceChildren();
      const emptyShipOpt = document.createElement('option');
      emptyShipOpt.value = '';
      emptyShipOpt.textContent = '-- Sin paquetería --';
      shipperSelect.appendChild(emptyShipOpt);

      shippersList.forEach((s) => {
        const opt = document.createElement('option');
        opt.value = s.shipperId;
        opt.textContent = s.companyName;
        if (String(s.shipperId) === String(prevShipper)) opt.selected = true;
        shipperSelect.appendChild(opt);
      });

      const customerItems = customers?.items || customers;
      if (isStaff && Array.isArray(customerItems)) {
        customersList = customerItems;
        const custSelect = document.getElementById('order-customer');
        const prevCust = custSelect.value;
        custSelect.replaceChildren();
        const emptyCustOpt = document.createElement('option');
        emptyCustOpt.value = '';
        emptyCustOpt.textContent = '-- Selecciona un cliente --';
        custSelect.appendChild(emptyCustOpt);

        customersList.forEach((c) => {
          const opt = document.createElement('option');
          opt.value = c.customerId;
          opt.textContent = `${c.customerId} - ${c.companyName}`;
          if (c.customerId === prevCust) opt.selected = true;
          custSelect.appendChild(opt);
        });
      }

      if (preserveCart && itemsList.children.length > 0) {
        syncExistingCartRowsWithCatalog();
      } else {
        itemsList.replaceChildren();
        addOrderItemRow();
      }
    } catch {
      showToast('No se pudieron cargar los catálogos para crear órdenes.', 'error');
    }
  }

  function validateOrderBeforeSubmit() {
    const token = localStorage.getItem(CONFIG.TOKEN_KEY);
    if (!token) {
      return { valid: false, message: 'Tu sesión no es válida. Inicia sesión nuevamente.' };
    }

    const rows = Array.from(itemsList.querySelectorAll('.order-item-row'));
    if (rows.length === 0) {
      return { valid: false, message: 'El carrito está vacío. Agrega al menos un producto.' };
    }
    if (rows.length > 50) {
      return { valid: false, message: 'No puedes enviar más de 50 productos distintos en una orden.' };
    }

    const fieldErrors = {};
    const seenProductIds = new Set();
    const cleanItems = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const prodRaw = row.querySelector('select').value;
      const qtyRaw = row.querySelector('input[type="number"]').value;
      const prodId = Number(prodRaw);
      const qty = Number(qtyRaw);

      if (!prodRaw || !Number.isInteger(prodId) || prodId <= 0) {
        fieldErrors[`Items[${i}]`] = ['Selecciona un producto válido.'];
        return { valid: false, message: `Selecciona un producto válido en la línea ${i + 1}.`, fieldErrors };
      }

      if (seenProductIds.has(prodId)) {
        fieldErrors[`Items[${i}]`] = ['Producto repetido en el carrito.'];
        return { valid: false, message: 'No se permiten productos repetidos. Ajusta la cantidad en una sola línea.', fieldErrors };
      }
      seenProductIds.add(prodId);

      if (!qtyRaw || !Number.isFinite(qty) || !Number.isInteger(qty) || qty <= 0 || qty > 32767) {
        fieldErrors[`Items[${i}]`] = ['Cantidad inválida (entero entre 1 y 32,767).'];
        return { valid: false, message: `La cantidad en la línea ${i + 1} debe ser un entero entre 1 y 32,767.`, fieldErrors };
      }

      const prod = catalogMap.get(prodId);
      if (!prod) {
        fieldErrors[`Items[${i}]`] = ['El producto ya no existe en el catálogo.'];
        return { valid: false, message: `El producto #${prodId} ya no existe en el catálogo.`, fieldErrors };
      }

      if (prod.discontinued) {
        fieldErrors[`Items[${i}]`] = ['Producto descontinuado.'];
        return { valid: false, message: `"${prod.productName}" está descontinuado y no puede comprarse.`, fieldErrors };
      }

      const price = Number(prod.unitPrice);
      const stock = Number(prod.unitsInStock);

      if (!Number.isFinite(price) || price < 0 || !Number.isFinite(stock) || stock < 0) {
        fieldErrors[`Items[${i}]`] = ['Datos de precio o stock inválidos.'];
        return { valid: false, message: `"${prod.productName}" tiene datos de inventario inválidos.`, fieldErrors };
      }

      if (stock === 0 || qty > stock) {
        fieldErrors[`Items[${i}]`] = [`Stock disponible: ${stock}.`];
        return { valid: false, message: `Stock insuficiente para "${prod.productName}" (disponible: ${stock}).`, fieldErrors };
      }

      cleanItems.push({ productId: prodId, quantity: qty });
    }

    const formData = new FormData(newOrderForm);
    const rawCustomerId = (formData.get('customerId') || '').toString().trim();
    const rawShipVia = (formData.get('shipVia') || '').toString().trim();
    const rawShipAddress = (formData.get('shipAddress') || '').toString();
    const rawShipCity = (formData.get('shipCity') || '').toString();
    const rawShipCountry = (formData.get('shipCountry') || '').toString();

    const shipAddress = rawShipAddress.trim();
    const shipCity = rawShipCity.trim();
    const shipCountry = rawShipCountry.trim();

    if (hasHtmlTags(shipAddress) || hasHtmlTags(shipCity) || hasHtmlTags(shipCountry)) {
      return { valid: false, message: "Los campos de envío no pueden contener '<' o '>'." };
    }

    if (isStaff && rawCustomerId.length !== 5) {
      fieldErrors.CustomerId = ['El cliente es obligatorio (ID de 5 caracteres).'];
    }

    let shipVia = null;
    if (rawShipVia !== '') {
      shipVia = Number(rawShipVia);
      if (!Number.isInteger(shipVia) || shipVia <= 0) {
        fieldErrors.ShipVia = ['Selecciona una paquetería válida.'];
      }
    }

    if (rawShipAddress.length > 0 && shipAddress.length === 0) {
      fieldErrors.ShipAddress = ['No puede contener solo espacios.'];
    } else if (shipAddress.length > 60) {
      fieldErrors.ShipAddress = ['Máximo 60 caracteres.'];
    }

    if (rawShipCity.length > 0 && shipCity.length === 0) {
      fieldErrors.ShipCity = ['No puede contener solo espacios.'];
    } else if (shipCity.length > 15) {
      fieldErrors.ShipCity = ['Máximo 15 caracteres.'];
    }

    if (rawShipCountry.length > 0 && shipCountry.length === 0) {
      fieldErrors.ShipCountry = ['No puede contener solo espacios.'];
    } else if (shipCountry.length > 15) {
      fieldErrors.ShipCountry = ['Máximo 15 caracteres.'];
    }

    if (Object.keys(fieldErrors).length > 0) {
      return { valid: false, message: 'Revisa los datos de la compra e inténtalo nuevamente.', fieldErrors };
    }

    const payload = {
      ...(isStaff ? { customerId: rawCustomerId.toUpperCase() } : {}),
      ...(shipVia !== null ? { shipVia } : {}),
      ...(shipAddress ? { shipAddress } : {}),
      ...(shipCity ? { shipCity } : {}),
      ...(shipCountry ? { shipCountry } : {}),
      items: cleanItems
    };

    return { valid: true, payload };
  }

  function startRateLimitCooldown(seconds) {
    if (cooldownTimer) clearInterval(cooldownTimer);
    let remaining = seconds;
    btnSubmitOrder.disabled = true;
    btnSubmitOrder.textContent = `Espera ${remaining}s...`;

    cooldownTimer = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(cooldownTimer);
        cooldownTimer = null;
        isSubmittingOrder = false;
        btnSubmitOrder.disabled = false;
        btnSubmitOrder.textContent = 'Confirmar Orden';
      } else {
        btnSubmitOrder.textContent = `Espera ${remaining}s...`;
      }
    }, 1000);
  }

  async function showOrderDetail(orderId) {
    try {
      const detail = await apiFetch(`/api/ventas/${orderId}`);
      detailPanel.replaceChildren();

      const header = document.createElement('div');
      header.className = 'section-header';
      const h3 = document.createElement('h3');
      h3.textContent = `Detalle de Orden #${detail.summary.orderId}`;
      const btnClose = document.createElement('button');
      btnClose.type = 'button';
      btnClose.className = 'btn-small btn-secondary';
      btnClose.textContent = 'Cerrar detalle';
      btnClose.addEventListener('click', () => detailPanel.classList.add('hidden'));
      header.append(h3, btnClose);

      const shippingInfo = document.createElement('p');
      shippingInfo.className = 'hint';
      shippingInfo.textContent = `Envío: ${detail.shipAddress || 'Sin dirección'}, ${detail.shipCity || '-'}, ${detail.shipCountry || '-'}`;

      const table = document.createElement('table');
      table.className = 'data-table';
      table.innerHTML = `
        <thead>
          <tr>
            <th>Producto</th>
            <th>Precio Unit.</th>
            <th>Cantidad</th>
            <th>Descuento</th>
            <th>Subtotal</th>
          </tr>
        </thead>
        <tbody></tbody>
      `;
      const tbody = table.querySelector('tbody');

      detail.details.forEach((item) => {
        const tr = document.createElement('tr');
        const tdProd = document.createElement('td');
        tdProd.textContent = item.productName;
        const tdPrice = document.createElement('td');
        tdPrice.textContent = formatCurrency(item.unitPrice);
        const tdQty = document.createElement('td');
        tdQty.textContent = item.quantity;
        const tdDisc = document.createElement('td');
        tdDisc.textContent = `${Math.round((item.discount || 0) * 100)}%`;
        const tdSub = document.createElement('td');
        tdSub.textContent = formatCurrency(item.subtotal);
        tr.append(tdProd, tdPrice, tdQty, tdDisc, tdSub);
        tbody.appendChild(tr);
      });

      const totals = document.createElement('p');
      totals.style.marginTop = '0.75rem';
      totals.style.fontWeight = '600';
      totals.textContent = `Subtotal: ${formatCurrency(detail.summary.subtotal)} | Envío: ${formatCurrency(detail.summary.freight)} | Total: ${formatCurrency(detail.summary.total)}`;

      detailPanel.append(header, shippingInfo, table, totals);
      detailPanel.classList.remove('hidden');
      detailPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) {
      showToast(err.message || 'No se pudo cargar el detalle de la orden.', 'error');
    }
  }

  async function loadOrders(offset = 0) {
    currentOffset = offset;
    ordersStatus.textContent = 'Cargando órdenes...';
    ordersTbody.replaceChildren();
    ordersPagination.replaceChildren();

    try {
      const params = new URLSearchParams({
        limit: String(pageSize),
        offset: String(currentOffset)
      });

      const fromVal = document.getElementById('filter-from').value;
      const toVal = document.getElementById('filter-to').value;
      if (fromVal) params.set('from', fromVal);
      if (toVal) params.set('to', toVal);

      if (isStaff) {
        const custVal = document.getElementById('filter-customer-id').value.trim().toUpperCase();
        if (custVal) params.set('customerId', custVal);
      }

      const data = await apiFetch(`/api/ventas?${params.toString()}`);

      if (!data.items || data.items.length === 0) {
        ordersStatus.textContent = 'No se encontraron órdenes registradas con estos criterios.';
        return;
      }

      const currentPage = Math.floor(data.offset / data.limit) + 1;
      const totalPages = Math.max(1, Math.ceil(data.totalCount / data.limit));
      ordersStatus.textContent = `Mostrando ${data.items.length} de ${data.totalCount} órdenes.`;

      data.items.forEach((ord) => {
        const tr = document.createElement('tr');

        const tdId = document.createElement('td');
        tdId.textContent = `#${ord.orderId}`;
        tr.appendChild(tdId);

        if (isStaff) {
          const tdCust = document.createElement('td');
          tdCust.textContent = ord.customerId || '-';
          tr.appendChild(tdCust);
        }

        const tdDate = document.createElement('td');
        tdDate.textContent = formatDate(ord.orderDate);

        const tdSub = document.createElement('td');
        tdSub.textContent = formatCurrency(ord.subtotal);

        const tdFreight = document.createElement('td');
        tdFreight.textContent = formatCurrency(ord.freight);

        const tdTotal = document.createElement('td');
        tdTotal.style.fontWeight = '600';
        tdTotal.textContent = formatCurrency(ord.total);

        const tdAction = document.createElement('td');
        const btnDetail = document.createElement('button');
        btnDetail.type = 'button';
        btnDetail.className = 'btn-small';
        btnDetail.textContent = 'Ver detalle';
        btnDetail.addEventListener('click', () => showOrderDetail(ord.orderId));
        tdAction.appendChild(btnDetail);

        tr.append(tdDate, tdSub, tdFreight, tdTotal, tdAction);
        ordersTbody.appendChild(tr);
      });

      const btnPrev = document.createElement('button');
      btnPrev.type = 'button';
      btnPrev.textContent = '← Anterior';
      btnPrev.disabled = currentOffset <= 0;
      btnPrev.addEventListener('click', () => loadOrders(Math.max(0, currentOffset - pageSize)));

      const pageSpan = document.createElement('span');
      pageSpan.textContent = `Página ${currentPage} de ${totalPages}`;

      const btnNext = document.createElement('button');
      btnNext.type = 'button';
      btnNext.textContent = 'Siguiente →';
      btnNext.disabled = currentOffset + data.items.length >= data.totalCount;
      btnNext.addEventListener('click', () => loadOrders(currentOffset + pageSize));

      ordersPagination.append(btnPrev, pageSpan, btnNext);
    } catch (err) {
      ordersStatus.textContent = '';
      showToast(err.message || 'Error al cargar las órdenes.', 'error');
    }
  }

  document.getElementById('btn-toggle-new-order').addEventListener('click', () => {
    newOrderForm.classList.toggle('hidden');
  });

  document.getElementById('btn-cancel-order').addEventListener('click', () => {
    newOrderForm.classList.add('hidden');
  });

  document.getElementById('btn-add-order-item').addEventListener('click', () => addOrderItemRow());

  document.getElementById('orders-filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    loadOrders(0);
  });

  document.getElementById('btn-clear-orders-filter').addEventListener('click', () => {
    document.getElementById('filter-from').value = '';
    document.getElementById('filter-to').value = '';
    if (isStaff) document.getElementById('filter-customer-id').value = '';
    loadOrders(0);
  });

  newOrderForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmittingOrder) return;

    clearFieldErrors();
    setFormAlert('');

    const validation = validateOrderBeforeSubmit();
    if (!validation.valid) {
      if (validation.fieldErrors) applyFieldErrors(validation.fieldErrors);
      setFormAlert(validation.message, true);
      showToast(validation.message, 'error');
      return;
    }

    isSubmittingOrder = true;
    btnSubmitOrder.disabled = true;
    btnSubmitOrder.textContent = 'Procesando compra...';
    let keepLocked = false;

    try {
      const created = await apiFetch('/api/ventas', {
        method: 'POST',
        body: JSON.stringify(validation.payload)
      });

      if (created && created.summary) {
        showToast(`Orden #${created.summary.orderId} registrada correctamente.`, 'success');
        newOrderForm.reset();
        clearFieldErrors();
        setFormAlert('');
        itemsList.replaceChildren();
        newOrderForm.classList.add('hidden');
        await Promise.all([loadOrders(0), loadFormCatalogs({ preserveCart: false })]);
      }
    } catch (err) {
      if (err.fieldErrors) {
        applyFieldErrors(err.fieldErrors);
      }

      if (err.status === 401) {
        showToast(err.message, 'error');
        window.location.hash = '#/login';
        return;
      }

      if (err.status === 404 || err.status === 409) {
        await loadFormCatalogs({ preserveCart: true });
        if (err.message && err.message.toLowerCase().includes('inactivo')) {
          btnSubmitOrder.disabled = true;
          keepLocked = true;
        }
      }

      if (err.status === 429) {
        keepLocked = true;
        startRateLimitCooldown(err.retryAfter || 10);
      }

      if (err.status === 0) {
        await loadOrders(0);
      }

      setFormAlert(err.message || 'No se pudo registrar la orden.', true);
      showToast(err.message || 'No se pudo registrar la orden.', 'error');
    } finally {
      if (!keepLocked) {
        isSubmittingOrder = false;
        btnSubmitOrder.disabled = false;
        btnSubmitOrder.textContent = 'Confirmar Orden';
      }
    }
  });

  await Promise.all([loadFormCatalogs({ preserveCart: false }), loadOrders(0)]);
}