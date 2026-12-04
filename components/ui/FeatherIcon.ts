import createIconSet from '@expo/vector-icons/createIconSet';
import glyphMap from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Feather.json';

/**
 * Feather com a fonte copiada para assets/fonts.
 * O Cloudflare Pages não publica pastas chamadas `node_modules`, e o Expo exporta a fonte
 * original em `assets/node_modules/...` — na web os ícones sumiam. Mesmo glyphMap e nomes.
 */
const Feather = createIconSet(glyphMap, 'feather', require('../../assets/fonts/Feather.ttf'));

export default Feather;
