/**
 * Sugestões de "Detalhes técnicos" por categoria existente (app_config.categories).
 * Todos opcionais e editáveis; a chave é comparada sem acento e em maiúsculas.
 */
export const TECH_SPEC_PRESETS: Record<string, string[]> = {
  CFTV: ['Resolução das câmeras', 'Dias de gravação', 'Acesso remoto no celular', 'Visão noturna'],
  REDES: ['Categoria do cabo', 'Velocidade do link', 'Cobertura Wi-Fi', 'Pontos certificados'],
  AUTOMACAO: ['Plataforma/app', 'Funciona com Alexa/Google', 'Dispositivos inclusos'],
  ELETRICA: ['Padrão de tomada', 'Bitola do cabo', 'Conforme NBR 5410'],
};
