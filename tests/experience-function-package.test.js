import test from 'node:test';
import assert from 'node:assert/strict';
import {functionDeployMetadata} from '../tools/fe/function-deploy-metadata.mjs';
const entry={name:'experience-pilot',buildData:{bootstrapVersion:'2.18.0',runtimeAPIVersion:2},runtime:'js',runtimeVersion:'nodejs22.x',invocationMode:'stream'};
test('function upload uses the new manifest concrete runtime and matching bootstrap',()=>{
 assert.deepEqual(functionDeployMetadata(entry,{bootstrap_version:'2.18.0'}),{build_data:entry.buildData,runtime:'nodejs22.x',invocation_mode:'stream'});
});
test('the observed stale bootstrap metadata and generic runtime cannot be published',()=>{
 assert.throws(()=>functionDeployMetadata(entry,{bootstrap_version:'2.1.1'}),/bootstrap_manifest_mismatch/);
 assert.throws(()=>functionDeployMetadata({...entry,runtimeVersion:undefined},{bootstrap_version:'2.18.0'}),/concrete_node_runtime_required/);
});
