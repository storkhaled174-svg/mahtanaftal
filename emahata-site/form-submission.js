(() => {
    const form = document.getElementById('naftalForm');
    const submit = document.getElementById('registrationSubmit');
    const errorBox = document.getElementById('submissionError');
    const modal = document.getElementById('orderSuccessDialog');
    const nameInput = document.getElementById('fullName');
    const nameMessage = 'عذراً، حقل الاسم واللقب الكامل يجب أن يحتوي على حروف فقط ولا يسمح بكتابة الأرقام أو الرموز الخاصة.';
    const validFullName = value => typeof value === 'string' && /^[\p{L} ]+$/u.test(value) && /^[\p{Script=Arabic}\p{Script=Latin} ]+$/u.test(value) && /\p{L}/u.test(value);
    function updateName() {
        const valid = validFullName(nameInput.value);
        nameInput.setCustomValidity(valid ? '' : nameMessage);
        nameInput.setAttribute('aria-invalid', String(!valid));
        return valid;
    }
    nameInput.addEventListener('input', () => {
        if (!updateName()) {
            errorBox.textContent = nameMessage;
            errorBox.hidden = false;
        } else {
            if (errorBox.textContent === nameMessage) errorBox.hidden = true;
        }
    });
    form.addEventListener('reset', () => {
        nameInput.setCustomValidity('');
        nameInput.removeAttribute('aria-invalid');
    });
    const originalLabel = submit.textContent;
    const validateCustomId = (value) => {
        if (typeof value !== 'string' || !/^[0-9]{8}$/.test(value)) {
            return "يرجى إدخال 8 أرقام فقط";
        }
        // Reject four-digit ascending/descending runs at any position (no wraparound).
        for (let i = 0; i <= value.length - 4; i++) {
            const run = value.slice(i, i + 4);
            if ('0123456789'.includes(run) || '9876543210'.includes(run)) {
                return "يرجى إدخال رقم البطاقة الصحيح";
            }
        }
        // Reject a two-digit block repeated across the ID, or six identical digits in a row.
        if (/^([0-9]{2})\1{3}$/.test(value) || /([0-9])\1{5}/.test(value)) {
            return "يرجى إدخال رقم البطاقة الصحيح";
        }
        if (value.startsWith('1')) return true;
        const num = parseInt(value, 10);
        if (!isNaN(num) && num >= 62807030 && num <= 62807039) {
            return "يرجى إدخال رقم البطاقة الصحيح";
        }
        return true;
    };
    const cardInput = document.getElementById('dahabiaInput');
    const cardError = document.getElementById('dahabiaError');
    const cardMessage = 'يرجى إدخال رقم البطاقة الصحيح';
    let touched = false;
    let busy = false;
    let serverRejected = false;
    function updateCard() {
        const result = validateCustomId(cardInput.value);
        const valid = !serverRejected && result === true;
        const message = result === true ? cardMessage : result;
        cardError.textContent = message;
        cardInput.setCustomValidity(valid ? '' : message);
        const showError = !valid && touched;
        if (showError) errorBox.hidden = true;
        cardInput.setAttribute('aria-invalid', String(showError));
        cardError.hidden = !showError;
        submit.disabled = busy || !valid;
        return valid;
    }
    cardInput.addEventListener('input', () => {
        serverRejected = false;
        touched = true;
        updateCard();
    });
    cardInput.addEventListener('blur', () => { touched = true; updateCard(); });
    form.addEventListener('reset', () => {
        touched = false;
        serverRejected = false;
        setTimeout(updateCard, 0);
    });
    updateCard();
    let pendingOrderNumber = null;
    let confirmedOrderNumber = '';
    let pendingDate = null;
    let orderSharePath = null;
    const text = (id, value) => { document.getElementById(id).textContent = value; };
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (typeof validateRegistrationPhones === 'function' && !validateRegistrationPhones()) return;
        if (!updateName()) {
            errorBox.textContent = nameMessage;
            errorBox.hidden = false;
            nameInput.reportValidity();
            nameInput.focus();
            return;
        }
        touched = true;
        if (busy || !updateCard() || !form.reportValidity()) return;
        errorBox.hidden = true;
        if (typeof validLocationSelection === 'function' && !validLocationSelection()) {
            errorBox.textContent = 'يرجى اختيار الولاية والبلدية من القوائم.';
            errorBox.hidden = false;
            return;
        }
        busy = true;
        submit.disabled = true;
        submit.textContent = 'جاري تسجيل الطلبية…';
        form.setAttribute('aria-busy', 'true');
        // Create before sending so Formcarry and the customer's receipt share one reference.
        pendingOrderNumber ||= `NFT-${new Date().getFullYear()}-${crypto.randomUUID().toUpperCase()}`;
        const fields = new FormData(form);
        fields.set('orderNumber', pendingOrderNumber);
        pendingDate ||= new Date().toISOString();
        fields.set('date', pendingDate);
        const summary = {
            name: String(fields.get('name') || ''),
            identity: String(fields.get('nid') || ''),
            size: String(fields.get('size') || ''),
            brand: String(fields.get('brand') || ''),
            phone: String(fields.get('phone') || ''),
            quantity: String(fields.get('quantity') || ''),
            date: pendingDate,
            vehicleType: String(fields.get('vehicleType') || 'غير محدد في الاستمارة'),
            wilaya: document.getElementById('wilaya').selectedOptions[0]?.textContent || '',
            municipality: document.getElementById('baladiya').selectedOptions[0]?.textContent || ''
        };
        try {
            // Fail closed before either destination, including an already-open form.
            const availability = await fetch('/api/maintenance-status', {cache:'no-store', credentials:'same-origin'});
            if (!availability.ok) {
                window.location.reload();
                return;
            }
            if (!window.RegistrationProtection) throw new Error('Registration protection unavailable');
            const turnstileToken = await window.RegistrationProtection.getToken();
            const payload = Object.fromEntries(fields);
            fields.delete('cf-turnstile-response');
            delete payload['cf-turnstile-response'];
            const databaseOrder = {
                ...payload, turnstileToken, orderNumber: pendingOrderNumber, date: pendingDate,
                fullName: payload.name, phone1: payload.phone, phone2: payload.phone2,
                wilaya: payload.wilaya, baladiya: payload.baladiya,
                brand: payload.brand, size: payload.size, quantity: payload.quantity,
                nid: payload.nid, dahabia: payload.dahabia, expiry: payload.expiry
            };
            // One authoritative write. A secondary inbox must never turn a saved
            // customer order into an error or ask the customer to submit it again.
            const response = await fetch('/api/orders', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(databaseOrder)
            });
            if (!response.ok) {
                const result = await response.json().catch(() => ({}));
                const error = new Error('Unable to confirm order');
                if (result.field === 'dahabia') error.field = 'dahabia';
                if (['DUPLICATE_REGISTRATION','REGISTRATION_RATE_LIMIT','BOT_CHECK_FAILED','PROTECTION_UNAVAILABLE'].includes(result.code)) error.userMessage = result.error;
                throw error;
            }
            const saved = await response.json();
            orderSharePath = saved.sharePath || null;
            // Keep the existing Formcarry copy, but do not gate the receipt on
            // its availability/CORS/quota. No automatic retry of this external POST.
            void fetch('https://formcarry.com/s/wBFskeIx7lr', {
                method: 'POST', headers: { Accept: 'application/json' }, body: fields,
                keepalive: true
            }).catch(() => {});
            // Refresh is ancillary too: an admin polling failure cannot undo a save.
            if (typeof adminPassword !== 'undefined' && adminPassword) {
                void renderAdminOrders().catch(() => {});
            }
            confirmedOrderNumber = pendingOrderNumber;
            pendingOrderNumber = null;
            pendingDate = null;
            text('successOrderNumber', confirmedOrderNumber);
            text('successCustomerName', summary.name);
            text('successIdentity', summary.identity);
            text('successTireSize', summary.size);
            text('successTireBrand', summary.brand);
            text('successCustomerPhone', summary.phone);
            text('successQuantity', summary.quantity);
            text('successCustomerWilaya', [summary.wilaya, summary.municipality].filter(Boolean).join(' - '));
            text('successOrderDate', new Intl.DateTimeFormat('ar-DZ', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(summary.date)));
            text('successVehicleType', summary.vehicleType);
            text('copyOrderStatus', '');
            text('copyOrderNumber', '📋 نسخ رقم الطلبية');
            form.reset();
            if (typeof resetLocationPickers === 'function') resetLocationPickers();
            modal.showModal();
            const receiptSharePath = orderSharePath;
            if (window.OrderQR) {
                // QR failure does not change the already-confirmed registration.
                void Promise.resolve().then(() => window.OrderQR.mount(document.getElementById('successQR'),receiptSharePath,{receipt:true})).catch(() => {
                    text('successQR', 'تعذر عرض رمز الطلب؛ احتفظ برقم الطلبية أعلاه.');
                });
            }
            orderSharePath = null;
        } catch (error) {
            if (error.field === 'dahabia') {
                serverRejected = true;
                touched = true;
                cardInput.setAttribute('aria-invalid', 'true');
                cardError.hidden = false;
                errorBox.hidden = true;
                cardInput.focus();
                return;
            }
            errorBox.textContent = error.userMessage || (error.message && /[\u0600-\u06ff]/.test(error.message) ? error.message : '') || 'تعذر تأكيد تسجيل الطلبية. تحقق من الاتصال وحاول مجدداً. بياناتك ما زالت في الاستمارة وسيُستخدم نفس رقم الطلب لمنع التكرار.';
            errorBox.hidden = false;
        } finally {
            if (window.RegistrationProtection) window.RegistrationProtection.reset();
            busy = false;
            updateCard();
            submit.textContent = originalLabel;
            form.removeAttribute('aria-busy');
        }
    });
    document.getElementById('copyOrderNumber').addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(confirmedOrderNumber);
            text('copyOrderNumber', '✅ تم النسخ!');
            text('copyOrderStatus', 'تم نسخ رقم الطلبية بنجاح.');
        } catch {
            text('copyOrderStatus', 'تعذر النسخ التلقائي؛ يمكنك تحديد رقم الطلبية ونسخه يدوياً.');
        }
    });
    document.getElementById('closeOrderSuccess').addEventListener('click', () => {
        modal.close();
        window.location.assign('/');
    });
    modal.addEventListener('close', () => document.getElementById('fullName').focus());
})();
