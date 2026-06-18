---
id: azure-devops
title: Azure DevOps
description: Run Endtest automated tests from Azure DevOps Pipelines with the official Endtest extension
---

<meta name="description" content="Run Endtest automated tests from Azure DevOps Pipelines. Trigger tests, wait for results, publish test summaries, and gate deployments with the official Endtest extension.">
<meta name="keywords" content="endtest, azure devops, azure pipelines, azure devops extension, test automation, end-to-end testing, deployment gate">
<meta property="og:title" content="Endtest Azure DevOps Integration">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Endtest">
<meta property="og:description" content="Run Endtest tests from Azure DevOps Pipelines and use the results as a release gate.">
<meta property="og:image" content="https://app.endtest.io/images/endtest_black_logo_og.png">
<meta name="twitter:card" content="summary_large_image">

# Azure DevOps

Use the Endtest extension for Azure DevOps to trigger automated tests from a pipeline, wait for the results, publish a pipeline summary, and stop a deployment when Endtest reports failures or errors.

## Install the extension

1. Install **Endtest for Azure DevOps** from the Visual Studio Marketplace.
2. Select the Azure DevOps organization where the extension should be installed.
3. Open the project that contains your pipeline.

The extension adds:

- An **Endtest** service connection type
- A **Run Endtest Tests** pipeline task

## Create an Endtest service connection

1. Open **Project settings**.
2. Select **Service connections**.
3. Select **New service connection**.
4. Select **Endtest**.
5. Set the URL to `https://app.endtest.io/`.
6. Enter your Endtest **App ID** and **App Code**.
7. Give the connection a recognizable name, such as `Endtest Production`.
8. Save the connection.

The service connection keeps the App Code out of the pipeline YAML and logs.

## Add Endtest to a YAML pipeline

```yaml
steps:
  - task: EndtestRun@1
    name: runEndtest
    displayName: Run Endtest tests
    inputs:
      endtestService: 'Endtest Production'
      apiRequest: 'https://app.endtest.io/api.php?action=runWeb&suite=2945352&platform=windows&os=windows11&browser=chrome&browserVersion=latest&resolution=1280x1024&geolocation=sanfrancisco&cases=all&notes='
      timeoutMinutes: '30'
      pollIntervalSeconds: '30'
      resultsFormat: 'json-light'
      failPipeline: true
      publishSummary: true
      publishTestResults: true
```

Copy the API request from Endtest and remove `appId` and `appCode` when using a service connection. Requests that already contain those values continue to work for backward compatibility.

## Run multiple Endtest executions

An API request that uses an Endtest label can start multiple executions. Endtest returns comma-separated execution hashes, and the task waits for all of them before completing.

```yaml
steps:
  - task: EndtestRun@1
    name: regressionTests
    inputs:
      endtestService: 'Endtest Production'
      apiRequest: 'https://app.endtest.io/api.php?action=runWeb&label=Critical&platform=windows&os=windows11&browser=chrome&browserVersion=latest'
      timeoutMinutes: '60'
      pollIntervalSeconds: '30'
      failPipeline: true
```

The final task result contains aggregate totals across all executions.

## Task inputs

| Input | Default | Description |
|---|---|---|
| `endtestService` | None | Endtest service connection containing the App ID and App Code. Recommended unless the credentials are already present in the API request. |
| `apiRequest` | Required | Complete Endtest API request used to start the execution. |
| `timeoutMinutes` | `30` | Maximum wait time. Allowed range: 1 to 1440 minutes. |
| `pollIntervalSeconds` | `30` | Time between result checks. Allowed range: 5 to 300 seconds. |
| `resultsFormat` | `json-light` | Endtest result format. Supported values: `json-light` and `json`. |
| `failPipeline` | `true` | Fails the Azure task when Endtest reports failures or errors. |
| `publishSummary` | `true` | Adds an Endtest summary to the pipeline run. |
| `publishTestResults` | `true` | Publishes one JUnit result for each Endtest execution. |
| `testRunTitle` | `Endtest automated tests` | Title shown for the Azure DevOps test run. |

## Output variables

Give the task a YAML `name` to use its output variables in later steps:

```yaml
steps:
  - task: EndtestRun@1
    name: runEndtest
    inputs:
      endtestService: 'Endtest Production'
      apiRequest: '$(ENDTEST_API_REQUEST)'

  - script: |
      echo "Executions: $(runEndtest.executionCount)"
      echo "Passed: $(runEndtest.passed)"
      echo "Failed: $(runEndtest.failed)"
      echo "Results: $(runEndtest.resultUrls)"
    condition: always()
```

Available outputs:

- `executionCount`
- `hashes`
- `resultUrls`
- `testCases`
- `passed`
- `failed`
- `errors`
- `status`

## Use Endtest as a deployment gate

Place the Endtest task after the deployment step and keep `failPipeline` enabled:

```yaml
stages:
  - stage: DeployStaging
    jobs:
      - deployment: Deploy
        environment: staging
        strategy:
          runOnce:
            deploy:
              steps:
                - script: ./deploy-staging.sh

                - task: EndtestRun@1
                  displayName: Validate staging with Endtest
                  inputs:
                    endtestService: 'Endtest Production'
                    apiRequest: '$(ENDTEST_STAGING_API_REQUEST)'
                    failPipeline: true
```

A failed Endtest execution prevents later stages from running unless the pipeline uses a custom condition.

## Troubleshooting

### The task cannot find the App ID or App Code

Select an Endtest service connection, or include both credentials in the API request. The service connection is the recommended option.

### The task times out

Increase `timeoutMinutes`, confirm that the Endtest execution is not waiting for an unavailable machine, and verify that the Azure agent can reach `https://app.endtest.io/`.

### Endtest reports failures but the pipeline passes

Set `failPipeline` to `true`.

### No results appear in the Tests tab

Set `publishTestResults` to `true`. The first extension version publishes one Azure DevOps result per Endtest execution, while the pipeline summary contains the complete aggregate counts.

### The API request is rejected

The task accepts only HTTPS requests to `app.endtest.io`. Copy a fresh API request from Endtest and make sure it does not contain a URL fragment.
