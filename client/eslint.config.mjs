import js from '@eslint/js';
import ts from 'typescript-eslint';
import hooks from 'eslint-plugin-react-hooks';
export default ts.config({ignores:['node_modules/**','dist/**']},js.configs.recommended,...ts.configs.recommended,{files:['**/*.{ts,tsx}'],plugins:{'react-hooks':hooks},rules:{'react-hooks/rules-of-hooks':'error','react-hooks/exhaustive-deps':'warn'},languageOptions:{globals:{window:'readonly',document:'readonly',navigator:'readonly',fetch:'readonly',process:'readonly',console:'readonly',setTimeout:'readonly',clearTimeout:'readonly',URL:'readonly',Headers:'readonly',Request:'readonly',Response:'readonly',AbortController:'readonly',AbortSignal:'readonly',Buffer:'readonly',crypto:'readonly'}}});
