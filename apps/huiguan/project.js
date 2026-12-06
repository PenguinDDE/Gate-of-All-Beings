(function () {
  'use strict';
  var lab = window.IridescentlyDomains.config.labDirect;
  var local = window.IridescentlyDomains.rootFor(location.hostname) === 'localhost';
  document.getElementById('project-lab-link').href = local ? 'http://localhost:' + lab.localPort + '/' : 'https://' + lab.host + '/';
})();
