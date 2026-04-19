(() => {
  const scriptUrl = 'frontend/asistencia3.logic.js';
  const script = document.createElement('script');
  script.src = scriptUrl;
  script.defer = true;
  script.onerror = () => {
    console.error(`No se pudo cargar ${scriptUrl}`);
  };
  document.head.appendChild(script);
})();
