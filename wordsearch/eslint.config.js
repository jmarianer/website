import svelteConfig from './svelte.config.js';
import svelteBase from '../eslint.svelte-base.js';

export default svelteBase(svelteConfig, import.meta.dirname);
