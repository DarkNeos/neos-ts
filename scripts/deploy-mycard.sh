#!/bin/sh
set -eu

bucket=mycard
entry_key=neos/index.html
destination=s3://$bucket/neos
pipeline=${CI_PIPELINE_ID:?}
case "$pipeline" in *[!0-9]*) echo "Invalid CI_PIPELINE_ID" >&2; exit 1 ;; esac

store() {
    aws --endpoint-url=https://minio.mycard.moe:9000 "$@"
}

# A slower pipeline can acquire the deployment lock after a newer release.
# Listing the exact prefix also handles an empty bucket on the first deployment.
existing=$(store s3api list-objects-v2 --bucket "$bucket" --prefix "$entry_key" \
    --max-keys 1 --no-paginate --query 'Contents[0].Key' --output text)
if [ "$existing" = "$entry_key" ]; then
    deployed=$(store s3api head-object --bucket "$bucket" --key "$entry_key" \
        --query 'Metadata.pipeline' --output text)
    case "$deployed" in
        None) deployed=0 ;; # Entries published before the pipeline ID was recorded.
        *[!0-9]*|'') echo "Invalid pipeline ID on $entry_key" >&2; exit 1 ;;
    esac
    if [ "$deployed" -gt "$pipeline" ]; then
        echo "Skipping deployment because pipeline $deployed already published."
        exit 0
    fi
fi

# Old lobbies and open tabs may still request these build-specific files.
store s3 sync dist/assets/ "$destination/assets/"
store s3 sync dist/ "$destination/" --delete --exclude 'assets/*' --exclude index.html
store s3 cp dist/index.html "$destination/index.html" --content-type text/html \
    --cache-control no-cache --metadata "pipeline=$pipeline"
