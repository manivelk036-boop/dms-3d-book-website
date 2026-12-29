/* The page says "unavailable" by default. Payment details appear only when the admin has
   configured them, and the QR only after its image has really loaded. */
window.DMSPayment = function (changed) {
  var $ = function (id) { return document.getElementById(id); };
  function show(id) { $(id).hidden = false; }
  fetch('https://script.google.com/macros/s/AKfycbzZnOivAvXiUmkFb8DDuNUqFPC2vAgUDLuJpIS-LQqLaGDpaVkg4MogBaA1tucOFDydUA/exec?action=getPayment').then(function (r) { return r.json(); }).then(function (d) {
    if (!d) return;
    if (d.name) $('pay-name').textContent = d.name;
    if (d.upi) { $('pay-upi').textContent = 'UPI ID: ' + d.upi; show('pay-upi'); show('pay-after'); }
    if (changed) changed();
    if (!d.qr) return;
    var img = $('pay-qr');
    img.onload = function () {
      if (!img.naturalWidth) return;
      $('pay-soon').hidden = true; $('pay-card').dataset.state = 'ready';
      show('pay-qr'); show('pay-scan'); show('pay-after');
      if (changed) changed();
    };
    img.src = d.qr;
  }).catch(function () { /* stays unavailable */ });
};
