require('dotenv').config();

const port = process.env.PORT || 3000;

console.log('Iniciando bot-instagram...');
console.log(`Porta configurada: ${port}`);

process.on('SIGINT', () => {
  console.log('\nEncerrando bot-instagram (SIGINT)...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\nEncerrando bot-instagram (SIGTERM)...');
  process.exit(0);
});
