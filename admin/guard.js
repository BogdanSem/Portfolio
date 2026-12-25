// The admin panel must never run inside someone else's page
if (window.top === window.self) document.getElementById('antiFrame').remove();
else window.top.location = window.self.location.href;
