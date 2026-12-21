---
id: openmdao
title: Export from OpenMDAO
---

# Export from OpenMDAO

Generate an editable Prelude diagram when you run your Python model. The
plugin runs after OpenMDAO finishes setting up each problem, alongside its N2
report. You can keep your usual launch command and leave Prelude closed.

You need a serial OpenMDAO problem and OpenMDAO 3.39 or later in the 3.x
series. The plugin skips multi-rank MPI problems and warns you, since one
rank may see only part of the model.

## 1. Install the plugin once

In desktop Prelude, choose **Help → OpenMDAO Export… → Save Plugin…**.
Keep the name `prelude-openmdao.zip` and leave the archive zipped.

Activate the Python environment you use for your model. In a terminal, go to
the folder where you saved the ZIP and run

```sh
python -m pip install ./prelude-openmdao.zip
```

If you have a checkout of Prelude, you can skip the ZIP and install directly
from the repository root with `python -m pip install ./openmdao-report`.

Run `openmdao list_reports` in that environment. Look for **prelude** in the
list. Restart any notebook kernel or Python session that was running during
installation so OpenMDAO can discover the plugin.

## 2. Enable it for a run

Replace `model.py` with your script. These commands select both the interactive
OpenMDAO N2 and the editable Prelude diagram.

**macOS and Linux** — for one run in a terminal

```sh
OPENMDAO_REPORTS=n2,prelude python model.py
```

To enable both for the rest of the shell session, run
`export OPENMDAO_REPORTS=n2,prelude` once and launch your model as usual.

**Windows PowerShell** — for the current session

```powershell
$env:OPENMDAO_REPORTS = "n2,prelude"
python model.py
```

**IDE or batch job** — set the environment variable `OPENMDAO_REPORTS` to
`n2,prelude` in the run configuration.

The list **replaces** the default report selection. Use `prelude` alone to
generate only the JSON, or add `prelude` to your existing comma-separated
list. If the script explicitly selects reports for a problem, that choice
takes priority. Include the plugin in the list for that problem, for example
`om.Problem(reports=["n2", "prelude"])`. A problem with `reports=False` or
`reports=None` disables reports.

## 3. Open the result

On Home in Prelude, choose **Open** and select `prelude.json` in the problem’s
reports folder, beside `n2.html` if you enabled both. A problem named `wing`
normally writes to `wing_out/reports/prelude.json`. With several problems,
each has its own folder. If you have the problem in a Python session,
`print(prob.get_reports_dir())` shows the exact location.

**Use Save As to keep an editable copy outside the reports folder.** OpenMDAO
can clear that folder on the next run. Your copy is independent of the
Python model.

## Try a small model

Save this as `model.py` and use the command for your shell above.

```python
import openmdao.api as om

prob = om.Problem(name="wing")
prob.model.add_subsystem("aero", om.ExecComp("lift = 2 * area"))
prob.model.add_subsystem("structure", om.ExecComp("mass = load / 10"))
prob.model.connect("aero.lift", "structure.load")
prob.setup()
prob.run_model()
print(prob.get_reports_dir())
```

You should see two elements, **aero** and **structure**, with a connection
from `lift` to `load`. The input `area` stays open because OpenMDAO supplies
its default value.

## What the diagram contains

- Groups, explicit and implicit components, independent variable data blocks,
  and the input and output names of each component.
- Resolved connections, including promoted variables. OpenMDAO’s internal
  `_auto_ivc` is hidden.
- A driver when the model declares design variables or responses. Design
  variables feed their consumers from the driver, and responses feed back
  to it.
- Linear and nonlinear group solvers other than the default run-once solvers.

The file describes structure. It omits numerical values, iteration history,
and process lines. You can [add process lines](./processes.md) in Prelude.

## If no file appears

- **No prelude entry in `openmdao list_reports`** — check that
  `python -m pip show openmdao-prelude-report` finds the plugin in the
  environment running the model.
- **The plugin is listed but nothing was written** — check the report
  selection, the console for warnings, and whether the problem reached
  `final_setup()`. Both `run_model()` and `run_driver()` normally reach it.
  If you only want the diagram, call `prob.final_setup()` after `prob.setup()`
  instead of running a solve.
- **The run already finished before installation** — the plugin needs the live
  problem during final setup. It cannot recover a diagram from an old HTML report.

To restore the default reports, remove the variable from your run configuration,
use `unset OPENMDAO_REPORTS` in a Unix shell, or run
`Remove-Item Env:OPENMDAO_REPORTS` in PowerShell. To remove the plugin,
run `python -m pip uninstall openmdao-prelude-report`.

See the [OpenMDAO reports guide](https://openmdao.org/newdocs/versions/latest/features/reports/reports_system.html)
for more on selecting reports.
