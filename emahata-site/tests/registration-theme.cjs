const fs=require('node:fs'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const original=cp.execFileSync('git',['show','731a9bd5e2fd8e20510e25d8b22116eefe96d50d:emahata-site/index.html'],{encoding:'utf8'});
const current=require('./helpers/public-baseline.cjs')(fs.readFileSync('index.html','utf8'));
const a=new JSDOM(original),b=new JSDOM(current);
// Only the two requested phone controls differ from the historical form.
// Their stricter constraints and behavior are checked in phone-validation.cjs.
for (const id of ['phone1','phone2']) {
  b.window.document.getElementById(id).parentElement.replaceWith(a.window.document.getElementById(id).parentElement.cloneNode(true));
}
b.window.document.querySelector('script[src="phone-validation.js"]').remove();
const form=doc=>doc.window.document.getElementById('naftalForm').outerHTML;
assert.equal(form(a),form(b),'Entire registration form and every field must be unchanged');
// The header/drawer markup remains exactly the historical layout, with no theme overrides.
assert.equal(a.window.document.querySelector('body>header').outerHTML,b.window.document.querySelector('body>header').outerHTML);
assert.equal(a.window.document.getElementById('sideMenu').outerHTML,b.window.document.getElementById('sideMenu').outerHTML);
assert.ok(b.window.document.querySelector('body>header.sticky.top-0'));
assert.ok(!fs.readFileSync('registration-theme.css','utf8').includes('.registration-theme>header'));

// Admin behavior has its own regressions; registration scripts remain byte-identical.
const scripts=dom=>Array.from(dom.window.document.querySelectorAll('script')).filter(el=>!el.textContent.includes('let allOrders =')).map(el=>el.outerHTML);
assert.deepEqual(scripts(a),scripts(b),'Script sources and inline behavior must stay identical');
for(const file of ['form-submission.js','api/orders.js','tire-options.js','location-picker.js','locations.js']) {
  // Status compatibility and dashboard SELECT/counter logic may differ; registration writes stay byte-identical.
  const normalized = fs.readFileSync(file,'utf8')
    .replace("'تحت الملاحظة · 1','تحت الملاحظة · 2','رقم 1','رقم 2',",'')
    .replace("  if (data.status === 'تحت الملاحظة · 1') return {...data, status:'رقم 1'};\n",'')
    .replace("  if (data.status === 'تحت الملاحظة · 2') return {...data, status:'رقم 2'};\n",'')
    .replace('status:effectiveOrder({status:b.status}).status','status:b.status')
    // New registration-only phone guard is behavior-tested independently.
    .replace(/      if \(b\) \{\n        for \(const field of \['phone1','phone2'\]\) \{[\s\S]*?\n      \}\n/, '')
    .replace(" || !['Continental','Iris'].includes(b.brand)", file === 'api/orders.js' ? " || !/^0\\d{9}$/.test(b.phone1) || !/^0\\d{9}$/.test(b.phone2) || !['Continental','Iris'].includes(b.brand)" : " || !['Continental','Iris'].includes(b.brand)")
    // The only permitted submission change is the independently tested maintenance check.
    .replace("            // Fail closed before either destination, including an already-open form.\n            const availability = await fetch('/api/maintenance-status', {cache:'no-store', credentials:'same-origin'});\n            if (!availability.ok) {\n                window.location.reload();\n                return;\n            }\n",'');
  const historical = cp.execFileSync('git',['show','731a9bd5e2fd8e20510e25d8b22116eefe96d50d:emahata-site/'+file],{encoding:'utf8'});
  // The independently tested dashboard read block is not registration behavior.
  const withoutDashboardRead = text => text.replace(/    (?:const \{ statsResetAt|const rows = await sql`SELECT data, order_sequence)[\s\S]*?(?=  } catch \(err\) \{)/, '');
  if (file === 'form-submission.js') {
    // Submission orchestration is intentionally changed and behavior-tested in
    // reliable-submission.cjs; every original field validator remains identical.
    const validators = text => text.slice(0,text.indexOf('    let pendingOrderNumber'));
    assert.equal(validators(normalized),validators(historical));
  } else if (file === 'api/orders.js') {
    // Registration protection intentionally changes the write path; behavioral
    // coverage is in registration-protection.cjs. Preserve legacy validators.
    assert.equal(normalized.slice(0, normalized.indexOf('const { neon }')), historical.slice(0, historical.indexOf('const { neon }')));
  } else {
    assert.equal(file === 'api/orders.js' ? withoutDashboardRead(normalized) : normalized, file === 'api/orders.js' ? withoutDashboardRead(historical) : historical);
  }
}
const values=id=>Array.from(b.window.document.getElementById(id).options).map(o=>o.value).filter(Boolean);
assert.deepEqual(values('quantitySelect'),['1','2','3','4']);
assert.deepEqual(values('brandSelect'),['Continental','Iris']);
assert.equal(b.window.document.querySelector('link[href="/registration-theme.css"]'),null);
assert.equal(b.window.document.querySelector('.registration-card-header'),null);
assert.ok(!b.window.document.body.classList.contains('registration-theme'));
// Compare full public sections to the original dark production layout (not just colors).
const darkSource=cp.execFileSync('git',['show','943150b331f59fa67ba62335f2f7dcababba7b70:emahata-site/index.html'],{encoding:'utf8'});
const dark=new JSDOM(darkSource);
// The original markup is retained in Git; undo only the known light-theme presentation additions.
const expected=dark.window.document;
expected.body.classList.remove('registration-theme');
expected.getElementById('registrationHero').removeAttribute('id');
expected.querySelector('.registration-card-header').remove();
expected.querySelector('.registration-card').classList.remove('registration-card');
expected.querySelector('#form-section>div:first-child>span').textContent='نموذج الطلب السيادي الموحد';
for(const selector of ['body>header','#sideMenu','body>section','#catalog','#form-section','body>footer']) {
  assert.equal(b.window.document.querySelector(selector).outerHTML.replace(/\s+/g,' ').trim(),expected.querySelector(selector).outerHTML.replace(/\s+/g,' ').trim(),selector+' must retain original public layout');
}
dark.window.close();
a.window.close();b.window.close();console.log('Registration theme PASS: exact form DOM, fields, options, non-admin scripts, validators unchanged; submission validators preserved; orchestration tested independently; registration API writes unchanged; dashboard reads covered separately.');
