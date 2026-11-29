(function () {
  'use strict';
  var domains = window.IridescentlyDomains;
  // This specific public sheet is stored on the .cn edition of the Hall.
  var publicationRoot = 'iridescently.cn';
  ['href', 'src'].forEach(function (attribute) {
    document.querySelectorAll('[data-published-' + attribute + ']').forEach(function (element) {
      var path = element.getAttribute('data-published-' + attribute);
      element.setAttribute(attribute, domains.url('huiguan', path, publicationRoot));
    });
  });
})();
