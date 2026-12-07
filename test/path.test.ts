import { normVpkPath } from '../dist/vpk.js';
import { describe, it } from 'mocha';
import assert from 'node:assert';

describe('Vpk: Path normalization', () => {

	it('Good paths', () => {
		assert.equal(normVpkPath('abc/def'), '/abc/def');
		assert.equal(normVpkPath('/abc/def'), '/abc/def');
		assert.equal(normVpkPath('abc/DEF/'), '/abc/def');

		assert.equal(normVpkPath('.abc/def'), '/.abc/def');
		assert.equal(normVpkPath('./abc/def'), '/abc/def');
		assert.equal(normVpkPath('/.abc/def'), '/.abc/def');
		
		assert.equal(normVpkPath('/abc/def.xyz'), '/abc/def.xyz');
		assert.equal(normVpkPath('abc/def/.xyz'), '/abc/def/.xyz');
	});
	
	it('Bad paths', () => {
		assert.equal(normVpkPath('../abc/def/'), '/../abc/def');
		assert.equal(normVpkPath('.//abc//def'), '/abc/def');
		assert.equal(normVpkPath('./\\abc\\def'), '/abc/def');
		assert.equal(normVpkPath('//////abc////def////'), '/abc/def');
	});

});
