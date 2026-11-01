// The newly packaged function, never the previous deploy, owns its upload metadata.
export function functionDeployMetadata(entry, zipMetadata) {
 if(entry?.name!=='experience-pilot'||entry.buildData?.runtimeAPIVersion!==2||entry.invocationMode!=='stream')throw Error('unexpected_function_manifest');
 if(entry.buildData.bootstrapVersion!==zipMetadata?.bootstrap_version)throw Error('bootstrap_manifest_mismatch');
 if(!/^nodejs\d+\.x$/.test(entry.runtimeVersion||''))throw Error('concrete_node_runtime_required');
 return {build_data:{...entry.buildData},runtime:entry.runtimeVersion,invocation_mode:entry.invocationMode};
}
