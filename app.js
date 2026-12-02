'use strict';

const elements = {
  brandHomeLink: document.getElementById('brandHomeLink'),
  authPanel: document.getElementById('authPanel'),
  authTitle: document.getElementById('authTitle'),
  authForm: document.getElementById('authForm'),
  authNameField: document.getElementById('authNameField'),
  authName: document.getElementById('authName'),
  authEmail: document.getElementById('authEmail'),
  authPassword: document.getElementById('authPassword'),
  authError: document.getElementById('authError'),
  authSubmit: document.getElementById('authSubmit'),
  authModeButton: document.getElementById('authModeButton'),
  passwordHelp: document.getElementById('passwordHelp'),
  accountControls: document.getElementById('accountControls'),
  accountName: document.getElementById('accountName'),
  logoutButton: document.getElementById('logoutButton'),
  myTripsButton: document.getElementById('myTripsButton'),
  appMain: document.getElementById('appMain'),
  homeView: document.getElementById('homeView'),
  homeError: document.getElementById('homeError'),
  tripCards: document.getElementById('tripCards'),
  homeCreateTripButton: document.getElementById('homeCreateTripButton'),
  homeJoinTripButton: document.getElementById('homeJoinTripButton'),
  tripView: document.getElementById('tripView'),
  tripSelect: document.getElementById('tripSelect'),
  currentMemberName: document.getElementById('currentMemberName'),
  tripContent: document.getElementById('tripContent'),
  noTripsPanel: document.getElementById('noTripsPanel'),
  totalSpent: document.getElementById('totalSpent'),
  expenseCount: document.getElementById('expenseCount'),
  myBalance: document.getElementById('myBalance'),
  myBalanceCaption: document.getElementById('myBalanceCaption'),
  settlementCount: document.getElementById('settlementCount'),
  settlementList: document.getElementById('settlementList'),
  memberTable: document.getElementById('memberTable'),
  expenseList: document.getElementById('expenseList'),
  historyCount: document.getElementById('historyCount'),
  expenseForm: document.getElementById('expenseForm'),
  concept: document.getElementById('concept'),
  amount: document.getElementById('amount'),
  currency: document.getElementById('currency'),
  exchangeRateWrap: document.getElementById('exchangeRateWrap'),
  exchangeRateLabel: document.getElementById('exchangeRateLabel'),
  exchangeRate: document.getElementById('exchangeRate'),
  payerName: document.getElementById('payerName'),
  splitMode: document.getElementById('splitMode'),
  participantList: document.getElementById('participantList'),
  manualShares: document.getElementById('manualShares'),
  baseAmountPreview: document.getElementById('baseAmountPreview'),
  formError: document.getElementById('formError'),
  clearExpenseButton: document.getElementById('clearExpenseButton'),
  saveExpenseButton: document.getElementById('saveExpenseButton'),
  aiText: document.getElementById('aiText'),
  parseAiButton: document.getElementById('parseAiButton'),
  aiStatus: document.getElementById('aiStatus'),
  newTripButton: document.getElementById('newTripButton'),
  newTripDialog: document.getElementById('newTripDialog'),
  newTripForm: document.getElementById('newTripForm'),
  closeTripDialog: document.getElementById('closeTripDialog'),
  tripName: document.getElementById('tripName'),
  tripCurrency: document.getElementById('tripCurrency'),
  tripMembers: document.getElementById('tripMembers'),
  tripOwnerName: document.getElementById('tripOwnerName'),
  tripFormError: document.getElementById('tripFormError'),
  joinTripButton: document.getElementById('joinTripButton'),
  deleteTripButton: document.getElementById('deleteTripButton'),
  emptyCreateTripButton: document.getElementById('emptyCreateTripButton'),
  emptyJoinTripButton: document.getElementById('emptyJoinTripButton'),
  joinTripDialog: document.getElementById('joinTripDialog'),
  joinTripForm: document.getElementById('joinTripForm'),
  closeJoinTripDialog: document.getElementById('closeJoinTripDialog'),
  inviteCode: document.getElementById('inviteCode'),
  joinTripError: document.getElementById('joinTripError'),
  tripInviteCode: document.getElementById('tripInviteCode')
};

let trips = [];
let state = null;
let currentTripId = null;
let currentUser = null;
let accessToken = sessionStorage.getItem('tripsplitter_token');
let authMode = 'login';

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...options.headers
    }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error && body.error.message ? body.error.message : 'La solicitud no pudo completarse.');
    error.status = response.status;
    error.code = body.error && body.error.code;
    error.fallbackManual = body.fallback_manual === true;
    if (response.status === 401 && accessToken) expireSession();
    throw error;
  }
  return body;
}

function expireSession(message = 'La sesión venció. Iniciá sesión nuevamente.') {
  accessToken = null;
  currentUser = null;
  sessionStorage.removeItem('tripsplitter_token');
  authMode = 'login';
  updateAuthMode();
  elements.accountControls.hidden = true;
  elements.appMain.hidden = true;
  elements.authPanel.hidden = false;
  setError(elements.authError, message);
}

function formatMoney(cents, currency) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(cents / 100);
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function setStatus(element, message, variant) {
  element.textContent = message;
  element.classList.remove('error', 'success');
  if (variant) element.classList.add(variant);
}

function setError(element, message) {
  element.textContent = message;
  element.hidden = !message;
}

function getSelectedParticipantIds() {
  return [...elements.participantList.querySelectorAll('input[type="checkbox"]:checked')].map((input) => input.value);
}

function selectedMembers() {
  if (!state) return [];
  const selected = new Set(getSelectedParticipantIds());
  return state.members.filter((member) => selected.has(member.id));
}

function renderParticipants() {
  if (!state) return;
  const previouslySelected = new Set(getSelectedParticipantIds());
  elements.participantList.replaceChildren();
  for (const member of state.members) {
    const label = makeElement('label', 'participant-option');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = member.id;
    checkbox.checked = previouslySelected.size === 0 || previouslySelected.has(member.id);
    checkbox.addEventListener('change', updateSplitMode);
    label.append(checkbox, makeElement('span', '', member.name));
    elements.participantList.append(label);
  }
  renderManualShares();
}

function updateSplitMode() {
  renderManualShares();
  updateAmountPreview();
}

function renderManualShares() {
  const manual = elements.splitMode.value === 'manual';
  const participants = selectedMembers();
  elements.manualShares.hidden = !manual;
  elements.manualShares.replaceChildren();
  if (!manual) return;
  const title = makeElement('span', 'field-help', `Ingresá cada parte en ${state.trip.currency}; la suma debe coincidir con el total convertido.`);
  elements.manualShares.append(title);
  for (const member of participants) {
    const row = makeElement('label', 'share-row');
    row.append(makeElement('span', '', member.name));
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
    input.dataset.memberId = member.id;
    input.setAttribute('aria-label', `Parte de ${member.name}`);
    input.placeholder = '0,00';
    input.addEventListener('input', updateAmountPreview);
    row.append(input);
    elements.manualShares.append(row);
  }
}

function renderDashboard() {
  if (!state) return;
  const { trip, members, expenses, settlements } = state;
  elements.totalSpent.textContent = formatMoney(state.total_spent_cents, trip.currency);
  elements.expenseCount.textContent = `${expenses.length} ${expenses.length === 1 ? 'gasto' : 'gastos'} cargados`;
  elements.settlementCount.textContent = settlements.length.toString();
  elements.historyCount.textContent = `${expenses.length} movimientos`;

  const member = members.find((item) => item.id === state.current_member_id);
  if (member) {
    elements.currentMemberName.textContent = member.name;
    if (member.net_cents > 0) {
      elements.myBalance.textContent = formatMoney(member.net_cents, trip.currency);
      elements.myBalanceCaption.textContent = 'Te deben, según los gastos registrados';
      elements.myBalance.className = 'summary-value balance-positive';
    } else if (member.net_cents < 0) {
      elements.myBalance.textContent = formatMoney(Math.abs(member.net_cents), trip.currency);
      elements.myBalanceCaption.textContent = 'Debés, según los gastos registrados';
      elements.myBalance.className = 'summary-value balance-negative';
    } else {
      elements.myBalance.textContent = formatMoney(0, trip.currency);
      elements.myBalanceCaption.textContent = 'Tu balance está al día';
      elements.myBalance.className = 'summary-value balance-positive';
    }
  }

  elements.memberTable.replaceChildren();
  for (const item of members) {
    const row = document.createElement('tr');
    const values = [
      item.name,
      formatMoney(item.spent_cents, trip.currency),
      formatMoney(item.consumed_cents, trip.currency),
      item.net_cents > 0 ? `+ ${formatMoney(item.net_cents, trip.currency)}` :
        item.net_cents < 0 ? `− ${formatMoney(Math.abs(item.net_cents), trip.currency)}` :
          formatMoney(0, trip.currency)
    ];
    for (const value of values) row.append(makeElement('td', '', value));
    elements.memberTable.append(row);
  }

  elements.settlementList.replaceChildren();
  if (!settlements.length) {
    elements.settlementList.append(makeElement('li', 'empty-state', 'No hay pagos pendientes para este grupo.'));
  } else {
    for (const settlement of settlements) {
      const item = makeElement('li', 'settlement-item');
      const copy = makeElement('span', 'settlement-copy');
      copy.append(
        makeElement('strong', '', settlement.from_name),
        makeElement('span', 'settlement-arrow', '→'),
        makeElement('strong', '', settlement.to_name)
      );
      item.append(copy, makeElement('strong', '', formatMoney(settlement.amount_cents, trip.currency)));
      elements.settlementList.append(item);
    }
  }

  elements.expenseList.replaceChildren();
  if (!expenses.length) {
    elements.expenseList.append(makeElement('li', 'empty-state', 'Todavía no hay gastos. Cargá el primero para ver el balance.'));
  } else {
    for (const expense of expenses) {
      const item = makeElement('li', 'expense-item');
      const icon = makeElement('span', 'expense-icon', '↗');
      icon.setAttribute('aria-hidden', 'true');
      const main = makeElement('div', 'expense-main');
      main.append(
        makeElement('div', 'expense-title', expense.concept),
        makeElement('div', 'expense-meta', `Pagó ${expense.payer_name} · ${expense.shares.length} participantes · ${new Date(expense.created_at).toLocaleDateString('es-AR')}`)
      );
      const amount = makeElement('div', 'expense-amount', formatMoney(expense.original_amount_cents, expense.original_currency));
      if (expense.original_currency !== trip.currency) {
        amount.append(makeElement('div', 'expense-base', `≈ ${formatMoney(expense.amount_cents, trip.currency)}`));
      }
      item.append(icon, main, amount);
      elements.expenseList.append(item);
    }
  }
}

function updateCurrency() {
  if (!state) return;
  const foreign = elements.currency.value !== state.trip.currency;
  elements.exchangeRateWrap.hidden = !foreign;
  elements.exchangeRateLabel.textContent = `1 ${elements.currency.value} = ? ${state.trip.currency}`;
  if (!foreign) elements.exchangeRate.value = '1';
  updateAmountPreview();
}

function decimalToCents(value, allowZero = false) {
  if (typeof value !== 'string' || !/^\d+(?:[.,]\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ''] = value.trim().replace(',', '.').split('.');
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if ((!allowZero && cents === 0n) || cents > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(cents);
}

function rateToMicros(value) {
  if (typeof value !== 'string' || !/^\d+(?:[.,]\d{1,6})?$/.test(value.trim())) return null;
  const [whole, fraction = ''] = value.trim().replace(',', '.').split('.');
  const micros = BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, '0'));
  if (micros <= 0n || micros > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(micros);
}

function getConvertedTotalCents() {
  const amountCents = decimalToCents(elements.amount.value);
  if (amountCents === null) return null;
  const rateMicros = elements.currency.value === state.trip.currency ? 1_000_000 : rateToMicros(elements.exchangeRate.value);
  if (rateMicros === null) return null;
  const converted = (BigInt(amountCents) * BigInt(rateMicros) + 500_000n) / 1_000_000n;
  if (converted <= 0n || converted > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(converted);
}

function updateAmountPreview() {
  if (!state) return;
  const originalAmountCents = decimalToCents(elements.amount.value);
  if (originalAmountCents === null) {
    elements.baseAmountPreview.textContent = '';
    return;
  }
  if (elements.currency.value !== state.trip.currency) {
    if (rateToMicros(elements.exchangeRate.value) === null) {
      elements.baseAmountPreview.textContent = 'Completá una cotización manual mayor que cero.';
      return;
    }
  }
  const cents = getConvertedTotalCents();
  if (cents !== null) {
    elements.baseAmountPreview.textContent = `Total para dividir: ${formatMoney(cents, state.trip.currency)} (${state.trip.currency}).`;
  }
}

function validateExpenseBody(body) {
  if (!body.concept || body.concept.length > 100) return 'Completá un concepto de hasta 100 caracteres.';
  if (decimalToCents(body.amount) === null) return 'Ingresá un importe positivo con hasta dos decimales.';
  if (body.participant_ids.length === 0) return 'Seleccioná al menos un participante.';
  if (body.currency !== state.trip.currency && rateToMicros(body.exchange_rate) === null) {
    return 'Ingresá una cotización manual válida para convertir a la moneda del viaje.';
  }
  if (body.split_mode === 'manual') {
    const shares = body.shares.map((share) => decimalToCents(share.amount, true));
    if (shares.some((amount) => amount === null)) return 'Completá cada parte con un importe válido.';
    if (shares.reduce((sum, amount) => sum + amount, 0) !== getConvertedTotalCents()) {
      return `La suma de las partes debe ser ${formatMoney(getConvertedTotalCents(), state.trip.currency)}.`;
    }
  }
  return '';
}

function renderFormOptions() {
  if (!state) return;
  const currentMember = state.members.find((member) => member.id === state.current_member_id);
  elements.payerName.textContent = currentMember ? currentMember.name : currentUser.name;
  renderParticipants();
  elements.currency.value = state.trip.currency;
  updateCurrency();
}

function renderTripCards() {
  const cards = document.createDocumentFragment();
  for (const trip of trips) {
    const card = makeElement('article', 'trip-card');
    const details = makeElement('div', 'trip-card-details');
    details.append(
      makeElement('h2', '', trip.name),
      makeElement('p', '', `${trip.member_count} integrantes · ${trip.currency}`)
    );
    const openButton = makeElement('button', 'button button-secondary', 'Abrir viaje');
    openButton.type = 'button';
    openButton.addEventListener('click', async () => {
      try {
        await loadTrip(trip.id);
        setError(elements.homeError, '');
      } catch (error) {
        setError(elements.homeError, error.message);
      }
    });
    card.append(details, openButton);
    cards.append(card);
  }
  elements.tripCards.replaceChildren(cards);
}

function showTripsHome() {
  currentTripId = null;
  state = null;
  elements.homeView.hidden = false;
  elements.tripView.hidden = true;
  elements.myTripsButton.hidden = true;
  elements.deleteTripButton.hidden = true;
  elements.noTripsPanel.hidden = trips.length > 0;
  elements.tripCards.hidden = trips.length === 0;
  elements.tripInviteCode.hidden = true;
  setError(elements.homeError, '');
}

async function loadTrips(preferredTripId) {
  const result = await requestJson('/api/trips');
  trips = result.trips;
  elements.tripSelect.replaceChildren();
  for (const trip of trips) {
    const option = document.createElement('option');
    option.value = trip.id;
    option.textContent = `${trip.name} · ${trip.member_count} integrantes`;
    elements.tripSelect.append(option);
  }
  renderTripCards();
  if (!preferredTripId) {
    showTripsHome();
    return;
  }
  await loadTrip(preferredTripId);
}

async function loadTrip(tripId) {
  state = await requestJson(`/api/trips/${encodeURIComponent(tripId)}`);
  currentTripId = tripId;
  elements.homeView.hidden = true;
  elements.tripView.hidden = false;
  elements.myTripsButton.hidden = false;
  elements.deleteTripButton.hidden = !state.trip.can_delete;
  elements.tripContent.hidden = false;
  elements.tripSelect.value = tripId;
  elements.tripInviteCode.textContent = `Código para invitar: ${state.trip.invite_code}`;
  elements.tripInviteCode.hidden = false;
  renderFormOptions();
  renderDashboard();
  setError(elements.formError, '');
}

elements.brandHomeLink.addEventListener('click', async (event) => {
  if (
    event.button !== 0
    || event.metaKey
    || event.ctrlKey
    || event.shiftKey
    || event.altKey
    || !currentUser
  ) return;

  event.preventDefault();
  try {
    await loadTrips();
  } catch (error) {
    setError(elements.homeError, error.message);
  }
});

function resetExpenseForm() {
  elements.expenseForm.reset();
  elements.splitMode.value = 'equal';
  elements.currency.value = state.trip.currency;
  elements.exchangeRate.value = '1';
  renderParticipants();
  updateCurrency();
}

elements.tripSelect.addEventListener('change', async () => {
  try {
    await loadTrip(elements.tripSelect.value);
    setStatus(elements.aiStatus, 'La IA es opcional; también podés completar el formulario.', '');
  } catch (error) {
    setError(elements.formError, error.message);
  }
});

elements.myTripsButton.addEventListener('click', async () => {
  try {
    await loadTrips();
  } catch (error) {
    setError(elements.homeError, error.message);
  }
});

elements.deleteTripButton.addEventListener('click', async () => {
  if (!state || !state.trip.can_delete) return;
  const tripId = currentTripId;
  const tripName = state.trip.name;
  const confirmed = window.confirm(
    `¿Eliminar definitivamente “${tripName}”? Se borrarán sus integrantes y todos sus gastos. Esta acción no se puede deshacer.`
  );
  if (!confirmed) return;

  elements.deleteTripButton.disabled = true;
  try {
    await requestJson(`/api/trips/${encodeURIComponent(tripId)}`, { method: 'DELETE' });
    trips = trips.filter((trip) => trip.id !== tripId);
    renderTripCards();
    showTripsHome();
    try {
      await loadTrips();
    } catch (error) {
      setError(elements.homeError, `El viaje se eliminó, pero no se pudo actualizar la lista: ${error.message}`);
    }
  } catch (error) {
    setError(elements.formError, error.message);
  } finally {
    elements.deleteTripButton.disabled = false;
  }
});

elements.currency.addEventListener('change', updateCurrency);
elements.amount.addEventListener('input', updateAmountPreview);
elements.exchangeRate.addEventListener('input', updateAmountPreview);
elements.splitMode.addEventListener('change', renderManualShares);

elements.expenseForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setError(elements.formError, '');
  const participantIds = getSelectedParticipantIds();
  const body = {
    concept: elements.concept.value.trim(),
    amount: elements.amount.value.trim(),
    currency: elements.currency.value,
    exchange_rate: elements.exchangeRate.value.trim(),
    participant_ids: participantIds,
    split_mode: elements.splitMode.value
  };
  if (body.split_mode === 'manual') {
    body.shares = [...elements.manualShares.querySelectorAll('input[data-member-id]')].map((input) => ({
      member_id: input.dataset.memberId,
      amount: input.value.trim()
    }));
  }
  const validationMessage = validateExpenseBody(body);
  if (validationMessage) {
    setError(elements.formError, validationMessage);
    return;
  }
  elements.saveExpenseButton.disabled = true;
  elements.saveExpenseButton.textContent = 'Guardando...';
  try {
    const result = await requestJson(`/api/trips/${encodeURIComponent(currentTripId)}/expenses`, {
      method: 'POST',
      body: JSON.stringify(body)
    });
    state = result;
    renderDashboard();
    resetExpenseForm();
    setStatus(elements.aiStatus, 'Gasto guardado. Revisá el balance actualizado.', 'success');
  } catch (error) {
    setError(elements.formError, error.message);
  } finally {
    elements.saveExpenseButton.disabled = false;
    elements.saveExpenseButton.textContent = 'Guardar gasto';
  }
});

elements.parseAiButton.addEventListener('click', async () => {
  const text = elements.aiText.value.trim();
  if (!text) {
    setStatus(elements.aiStatus, 'Escribí una descripción breve para intentar interpretarla.', 'error');
    elements.aiText.focus();
    return;
  }
  elements.parseAiButton.disabled = true;
  elements.parseAiButton.textContent = 'Interpretando…';
  setStatus(elements.aiStatus, 'Enviando texto para extraer concepto, importe y moneda…', '');
  try {
    const result = await requestJson('/api/ai/parse-expense', {
      method: 'POST',
      body: JSON.stringify({ text })
    });
    elements.concept.value = result.parsed.concept;
    elements.amount.value = result.parsed.amount;
    elements.currency.value = result.parsed.currency;
    updateCurrency();
    setStatus(elements.aiStatus, 'Borrador interpretado. Revisá los datos y completá pagador y participantes antes de guardar.', 'success');
    elements.concept.focus();
  } catch (error) {
    setStatus(elements.aiStatus, `${error.message} El formulario manual sigue disponible.`, 'error');
  } finally {
    elements.parseAiButton.disabled = false;
    elements.parseAiButton.textContent = '✦ Interpretar con IA';
  }
});

elements.clearExpenseButton.addEventListener('click', () => {
  resetExpenseForm();
  elements.aiText.value = '';
  setError(elements.formError, '');
  setStatus(elements.aiStatus, 'Formulario limpio. Podés empezar una nueva carga.', '');
  elements.concept.focus();
});

function openNewTripDialog() {
  setError(elements.tripFormError, '');
  elements.newTripForm.reset();
  elements.tripOwnerName.textContent = currentUser.name;
  elements.newTripDialog.showModal();
  elements.tripName.focus();
}

elements.newTripButton.addEventListener('click', openNewTripDialog);
elements.homeCreateTripButton.addEventListener('click', openNewTripDialog);

elements.closeTripDialog.addEventListener('click', () => elements.newTripDialog.close());
elements.newTripDialog.addEventListener('click', (event) => {
  if (event.target === elements.newTripDialog) elements.newTripDialog.close();
});

elements.newTripForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setError(elements.tripFormError, '');
  const members = elements.tripMembers.value.split(/[,\n]/).map((name) => name.trim()).filter(Boolean);
  try {
    const result = await requestJson('/api/trips', {
      method: 'POST',
      body: JSON.stringify({
        name: elements.tripName.value.trim(),
        currency: elements.tripCurrency.value,
        members
      })
    });
    elements.newTripDialog.close();
    await loadTrips(result.trip.id);
  } catch (error) {
    setError(elements.tripFormError, error.message);
  }
});

function updateAuthMode() {
  const registering = authMode === 'register';
  elements.authTitle.textContent = registering ? 'Crear cuenta' : 'Iniciá sesión';
  elements.authNameField.hidden = !registering;
  elements.authName.required = registering;
  elements.authPassword.autocomplete = registering ? 'new-password' : 'current-password';
  elements.passwordHelp.hidden = !registering;
  elements.authSubmit.textContent = registering ? 'Crear cuenta' : 'Iniciar sesión';
  elements.authModeButton.textContent = registering
    ? '¿Ya tenés cuenta? Iniciar sesión'
    : '¿No tenés cuenta? Crear una';
}

async function showAuthenticatedApp(user) {
  currentUser = user;
  elements.accountName.textContent = user.name;
  await loadTrips();
  elements.accountControls.hidden = false;
  elements.authPanel.hidden = true;
  elements.appMain.hidden = false;
}

elements.authModeButton.addEventListener('click', () => {
  authMode = authMode === 'login' ? 'register' : 'login';
  setError(elements.authError, '');
  updateAuthMode();
});

elements.authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setError(elements.authError, '');
  const registering = authMode === 'register';
  if (registering && elements.authPassword.value.length < 12) {
    setError(elements.authError, 'La contraseña debe tener al menos 12 caracteres.');
    return;
  }
  elements.authSubmit.disabled = true;
  elements.authSubmit.textContent = 'Conectando...';
  try {
    const result = await requestJson(`/api/auth/${registering ? 'register' : 'login'}`, {
      method: 'POST',
      body: JSON.stringify({
        ...(registering ? { name: elements.authName.value.trim() } : {}),
        email: elements.authEmail.value.trim(),
        password: elements.authPassword.value
      })
    });
    accessToken = result.token;
    sessionStorage.setItem('tripsplitter_token', accessToken);
    elements.authForm.reset();
    await showAuthenticatedApp(result.user);
  } catch (error) {
    setError(elements.authError, error.message);
  } finally {
    elements.authSubmit.disabled = false;
    updateAuthMode();
  }
});

elements.logoutButton.addEventListener('click', async () => {
  elements.logoutButton.disabled = true;
  try {
    await requestJson('/api/auth/logout', { method: 'POST' });
    expireSession('Cerraste sesión correctamente.');
  } catch (error) {
    setError(elements.authError, `No se pudo cerrar la sesión en el servidor: ${error.message}`);
  } finally {
    elements.logoutButton.disabled = false;
  }
});

function openJoinTripDialog() {
  setError(elements.joinTripError, '');
  elements.joinTripForm.reset();
  elements.joinTripDialog.showModal();
  elements.inviteCode.focus();
}

elements.joinTripButton.addEventListener('click', openJoinTripDialog);
elements.homeJoinTripButton.addEventListener('click', openJoinTripDialog);
elements.emptyJoinTripButton.addEventListener('click', openJoinTripDialog);
elements.emptyCreateTripButton.addEventListener('click', () => elements.newTripButton.click());
elements.closeJoinTripDialog.addEventListener('click', () => elements.joinTripDialog.close());
elements.joinTripDialog.addEventListener('click', (event) => {
  if (event.target === elements.joinTripDialog) elements.joinTripDialog.close();
});

elements.joinTripForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setError(elements.joinTripError, '');
  try {
    const result = await requestJson('/api/trips/join', {
      method: 'POST',
      body: JSON.stringify({ invite_code: elements.inviteCode.value.trim().toUpperCase() })
    });
    elements.joinTripDialog.close();
    await loadTrips(result.trip.id);
  } catch (error) {
    setError(elements.joinTripError, error.message);
  }
});

async function start() {
  if (!accessToken) return;
  try {
    const result = await requestJson('/api/auth/me');
    await showAuthenticatedApp(result.user);
  } catch (error) {
    if (error.status !== 401) setError(elements.authError, error.message);
  }
}

start();
