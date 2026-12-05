// Keep ASCII digits and the local mobile prefix strict; never silently rewrite
// an invalid/pasted number into a different customer's phone number.
function validateRegistrationPhones() {
    let firstInvalid = null;
    for (const id of ['phone1', 'phone2']) {
        const input = document.getElementById(id);
        input.dispatchEvent(new Event('invalid-phone-check'));
        if (!/^(05|06|07)[0-9]{8}$/.test(input.value)) firstInvalid ||= input;
    }
    if (firstInvalid) firstInvalid.focus();
    return !firstInvalid;
}
(() => {
    const message = 'يجب أن يتكون رقم الهاتف من 10 أرقام ويبدأ بـ 05 أو 06 أو 07 فقط.';
    for (const id of ['phone1', 'phone2']) {
        const input = document.getElementById(id);
        const error = document.getElementById(id + 'Error');
        const validate = () => {
            const valid = /^(05|06|07)[0-9]{8}$/.test(input.value);
            input.setCustomValidity(valid ? '' : message);
            input.setAttribute('aria-invalid', String(!valid));
            error.hidden = valid;
        };
        input.addEventListener('input', validate);
        input.addEventListener('blur', validate);
        // Native constraint validation may stop submission before submit fires.
        input.addEventListener('invalid', validate);
        input.addEventListener('invalid-phone-check', validate);
        input.form.addEventListener('reset', () => {
            input.setCustomValidity('');
            input.removeAttribute('aria-invalid');
            error.hidden = true;
        });
    }
})();
