(() => {
    let widget = null, token = '', loading = null, waiter = null;
    const message = 'تعذر تحميل اختبار الحماية. تحقق من الاتصال ثم حاول مجددًا.';
    const form = document.getElementById('naftalForm');
    const container = document.createElement('div');
    container.id = 'registrationProtection';
    container.setAttribute('aria-label', 'التحقق من أنك لست روبوتًا');
    form.insertBefore(container, document.getElementById('submissionError'));
    function reject() {
        token = '';
        if (waiter) { waiter.reject(new Error(message)); waiter = null; }
    }
    function initialize() {
        if (loading) return loading;
        loading = (async () => {
            const response = await fetch('/api/registration-config', {cache:'no-store'});
            if (!response.ok) throw new Error(message);
            const {siteKey} = await response.json();
            if (!siteKey) throw new Error(message);
            await new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
                script.async = true;
                const timer = setTimeout(() => {script.remove(); reject(new Error(message));}, 15000);
                script.onload = () => {clearTimeout(timer); resolve();};
                script.onerror = () => {clearTimeout(timer); script.remove(); reject(new Error(message));};
                document.head.appendChild(script);
            });
            widget = window.turnstile.render(container, {
                sitekey:siteKey, action:'registration', language:'ar', 'response-field':false,
                callback:value => {token = value; if (waiter) {waiter.resolve(value); waiter = null;}},
                'expired-callback':() => {reject(); window.turnstile.reset(widget);},
                'error-callback':reject, 'timeout-callback':reject
            });
        })().catch(error => {loading = null; throw error;});
        return loading;
    }
    window.RegistrationProtection = {
        async getToken() {
            await initialize();
            if (token) return token;
            // Retry a failed/expired challenge without losing the customer's fields.
            window.turnstile.reset(widget);
            if (token) return token;
            return new Promise((resolve, reject) => {
                const timer = setTimeout(() => {
                    waiter = null;
                    reject(new Error('يرجى إكمال اختبار الحماية ثم إعادة المحاولة.'));
                }, 120000);
                waiter = {resolve:value => {clearTimeout(timer); resolve(value);}, reject:error => {clearTimeout(timer); reject(error);}};
            });
        },
        reset() {token = ''; if (widget !== null) window.turnstile.reset(widget);}
    };
})();
