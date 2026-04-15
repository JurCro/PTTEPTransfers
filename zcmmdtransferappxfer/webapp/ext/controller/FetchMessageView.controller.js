/* global pako:true */

sap.ui.define([
	"sap/ui/core/mvc/Controller",
	"sap/ui/core/util/File",
	"sap/m/MessageBox",
	"sap/ui/model/json/JSONModel",
	"sap/ui/model/Filter",
	"sap/ui/model/FilterOperator",
	"sap/base/Log",
	"sap/ui/export/Spreadsheet",
	"sap/viz/ui5/controls/VizFrame",
    "sap/viz/ui5/data/FlattenedDataset",
    "sap/viz/ui5/controls/common/feeds/FeedItem",
    "sap/m/Panel",
    "sap/m/VBox",
    "sap/m/Label"
], function (Controller, File, MessageBox, JSONModel, Filter, FilterOperator, Log, Spreadsheet, VizFrame, FlattenedDataset, FeedItem, Panel, VBox, Label ) {
	"use strict";
	return Controller.extend("zcmmdtransferappxfer.ext.controller.FetchMessageView", {

		onInit: function () {
			const oView = this.getView();
			const oComp = this.getOwnerComponent();

			let oSharedModel = oComp.getModel("transferReport");
			if (!oSharedModel) {
				oSharedModel = new sap.ui.model.json.JSONModel({});
				oComp.setModel(oSharedModel, "transferReport");
			}

			// keep JSON as default if your XML uses {/TransferObjects}
			oView.setModel(oSharedModel);
			oView.setModel(oSharedModel, "transferReport");

			const oUIModel = new JSONModel({
				globalFilter: "",
				cellFilterOn: false,
				filterError: false,
				filterWarning: false,
				filterException: false,
				filterInformation: false
			});
			oView.setModel(oUIModel, "ui");

			// ✅ rerender when report data is written
			this._onTransferReportChanged = () => {
				// ✅ use the SAME model that fired the event
				const oModel = this.getView().getModel("transferReport") || oSharedModel;

				const aSystems = oModel.getProperty("/TransferReport/ObjectCounts/ObjectCount");
				console.log(aSystems)

				if (!Array.isArray(aSystems) || aSystems.length === 0) {
					const oContainer = this.byId("pieContainer");
					if (oContainer) oContainer.removeAllItems();
				} else {
					//Add later Pie Charts Rendering if needed
					//this.renderPieCharts();
				}

				this.updateTableCount();
			};
			oSharedModel.attachPropertyChange(this._onTransferReportChanged);
			this._onTransferReportChanged();

			this._bus = sap.ui.getCore().getEventBus();
  			this._bus.subscribe("transferReport", "resetTableState", this._resetTableState, this);
		},

		onAfterRendering: function () {
			// ✅ table binding exists for sure here (most of the time)
			this._attachTableCountHooks();
			this.updateTableCount();
			},

			_attachTableCountHooks: function () {
			if (this._tableHooksAttached) return;

			const oTable = this.byId("table");
			if (!oTable) return;

			const oBinding = oTable.getBinding("rows");
			if (!oBinding) return;

			// update when the binding refreshes/changes (filtering, initial setData, etc.)
			oBinding.attachChange(this.updateTableCount.bind(this));
			oBinding.attachDataReceived?.(this.updateTableCount.bind(this)); // for OData; harmless for JSON
			this._tableHooksAttached = true;
			},

			updateTableCount: function () {
			const oTable = this.byId("table");
			const oCountText = this.byId("tableCount");

			if (!oTable || !oCountText) return;

			const oBinding = oTable.getBinding("rows");
			if (!oBinding) {
				oCountText.setText("(0)");
				return;
			}

			// ✅ For JSONModel this is total length; for OData it may be only loaded length depending on mode
			const iCount = oBinding.getLength() || 0;
			oCountText.setText("(" + iCount + ")");
		},

		_resetTableState: function () {
			// defer to let FE finish rebinding / rendering
			setTimeout(() => {
				try {
				if (this.bIsDestroyed) return; // controller guard (works in many cases)

				const oView = this.getView();
				if (!oView || oView.bIsDestroyed) return;

				const oUIModel = oView.getModel("ui");
				if (oUIModel) {
					oUIModel.setProperty("/filterError", false);
					oUIModel.setProperty("/filterWarning", false);
					oUIModel.setProperty("/filterException", false);
					oUIModel.setProperty("/filterInformation", false);
					oUIModel.setProperty("/globalFilter", "");
				}

				const oTable = this.byId("table");
				if (!oTable || oTable.bIsDestroyed) return;

				const oBinding = oTable.getBinding("rows");
				if (oBinding) {
					oBinding.filter([]);
					oBinding.sort([]);
				}

				const aColumns = oTable.getColumns ? oTable.getColumns() : [];
				aColumns.forEach(col => {
					if (!col || col.bIsDestroyed) return;
					try {
					// clear column filter UI
					if (oTable.filter) oTable.filter(col, null);
					if (col.setSorted) col.setSorted(false);
					if (col.setFiltered) col.setFiltered(false);
					} catch (e) { /* swallow per-column */ }
				});

				this.updateTableCount();
				} catch (e) {
				// IMPORTANT: never let this bubble into FE navigation promise
				sap.base.Log.error("Reset table state failed", e && e.stack ? e.stack : e);
				}
			}, 0);
		},

		onExit: function () {
			const oSharedModel = this.getOwnerComponent().getModel("transferReport");
			if (this._bus) {
				this._bus.unsubscribe("transferReport", "resetTableState", this._resetTableState, this);
			}
			if (oSharedModel && this._onTransferReportChanged) {
				oSharedModel.detachPropertyChange(this._onTransferReportChanged);
			}
		},

		/*renderPieCharts: function () {
			const oView = this.getView();
			console.log("Entered Pie Charts.")

			// ✅ always use the shared JSON model
			const oModel = oView.getModel("transferReport") || oView.getModel();
			if (!oModel) return;

			let aSystems = oModel.getProperty("/TransferReport/ObjectCounts/ObjectCount");

			// ✅ normalize
			if (!aSystems) aSystems = [];
			if (!Array.isArray(aSystems)) aSystems = [aSystems];

			const oContainer = oView.byId("pieContainer");
			if (!oContainer) {
				sap.base.Log.error("pieContainer not found");
				return;
			}

			oContainer.removeAllItems();

			aSystems.forEach(system => {
				const systemName = system._system || "System";

				let aObjects = system.Object || [];
				if (!Array.isArray(aObjects)) aObjects = [aObjects];

				const oSystemPanel = new sap.m.Panel({
				headerText: systemName,
				expandable: true,
				expanded: true
				});

				const oChartsFlex = new sap.m.FlexBox({
				fitContainer: true,
				wrap: "Wrap",
				justifyContent: "Start"
				});

				aObjects.forEach(obj => {
				const aPieData = [
					{ Status: "Created", Value: Number(obj.Created) || 0 },
					{ Status: "Deleted", Value: Number(obj.Deleted) || 0 },
					{ Status: "Updated", Value: Number(obj.Updated) || 0 }
				];

				const oPieModel = new sap.ui.model.json.JSONModel(aPieData);

				const oVizFrame = new sap.viz.ui5.controls.VizFrame({
					vizType: "pie",
					height: "250px",
					width: "250px",
					uiConfig: { applicationSet: "fiori" }
				});

				oVizFrame.setModel(oPieModel);
				oVizFrame.setDataset(new sap.viz.ui5.data.FlattenedDataset({
					dimensions: [{ name: "Status", value: "{Status}" }],
					measures: [{ name: "Value", value: "{Value}" }],
					data: { path: "/" }
				}));

				oVizFrame.addFeed(new sap.viz.ui5.controls.common.feeds.FeedItem({
					uid: "size", type: "Measure", values: ["Value"]
				}));
				oVizFrame.addFeed(new sap.viz.ui5.controls.common.feeds.FeedItem({
					uid: "color", type: "Dimension", values: ["Status"]
				}));

				oVizFrame.setVizProperties({
					plotArea: { dataLabel: { visible: true, type: "value" } },
					legend: { visible: true, title: { visible: false } },
					title: { visible: false }
				});

				oChartsFlex.addItem(new sap.m.VBox({
					items: [
					new sap.m.Label({ text: obj.Type || "Type", design: "Bold" }),
					oVizFrame
					],
					width: "250px",
					alignItems: "Center",
					class: "sapUiSmallMargin"
				}));
				});

				oSystemPanel.addContent(oChartsFlex);
				oContainer.addItem(oSystemPanel);
			});
			},
		*/

		// ToggleMessageType buttons handler
        toggleMessageTypeFilter: function (oEvent) {
            const oView = this.getView();
            const oUIModel = oView.getModel("ui");
            const bPressed = oEvent.getParameter("pressed");
            const sText = oEvent.getSource().getText(); // Button text: Error, Warning, etc.

            switch (sText) {
                case "Errors":
                    oUIModel.setProperty("/filterError", bPressed);
                    break;
                case "Warnings":
                    oUIModel.setProperty("/filterWarning", bPressed);
                    break;
                case "Exceptions":
                    oUIModel.setProperty("/filterException", bPressed);
                    break;
                case "Information":
                    oUIModel.setProperty("/filterInformation", bPressed);
                    break;
            }

            this._applyMessageTypeFilters();
			this.updateTableCount();
        },

        _applyMessageTypeFilters: function () {
            const oView = this.getView();
			const oTable = oView.byId("table");
			const oBinding = oTable.getBinding("rows");
			const oUIModel = oView.getModel("ui");

			const aFilters = [];

			// MessageType toggle filters
			const aTypeFilters = [];
			if (oUIModel.getProperty("/filterError")) aTypeFilters.push(new Filter("MessageType", FilterOperator.EQ, "Error"));
			if (oUIModel.getProperty("/filterWarning")) aTypeFilters.push(new Filter("MessageType", FilterOperator.EQ, "Warning"));
			if (oUIModel.getProperty("/filterException")) aTypeFilters.push(new Filter("MessageType", FilterOperator.EQ, "Exception"));
			if (oUIModel.getProperty("/filterInformation")) aTypeFilters.push(new Filter("MessageType", FilterOperator.EQ, "Information"));
			if (aTypeFilters.length > 0) aFilters.push(new Filter(aTypeFilters, false)); // OR between types

			// Keep global search if any
			const sGlobal = oUIModel.getProperty("/globalFilter");
			if (sGlobal) {
				aFilters.push(new Filter([
					new Filter("ObjectId", FilterOperator.Contains, sGlobal),
					new Filter("SubObjectId", FilterOperator.Contains, sGlobal),
					new Filter("MainObjectType", FilterOperator.Contains, sGlobal),
					new Filter("Message", FilterOperator.Contains, sGlobal)
				], false));
			}

			const oCombinedFilter = aFilters.length > 0 ? new Filter(aFilters, true) : null; // AND between global and type filters
			oBinding.filter(oCombinedFilter, "Application");
			//Update Table Count
			this.updateTableCount();
        },

		/* 🔍 Global Search */
		onFilterGlobally: function (oEvent) {
            const sQuery = oEvent.getParameter("query");
			const oView = this.getView();
			const oTable = oView.byId("table");
			const oBinding = oTable.getBinding("rows");
			const oUIModel = oView.getModel("ui");

			const aFilters = [];

			// Global search filter
			if (sQuery) {
				aFilters.push(new Filter([
					new Filter("ObjectId", FilterOperator.Contains, sQuery),
					new Filter("SubObjectId", FilterOperator.Contains, sQuery),
					new Filter("MainObjectType", FilterOperator.Contains, sQuery),
					new Filter("Message", FilterOperator.Contains, sQuery)
				], false));
			}

			// MessageType toggle filters
			const aTypeFilters = [];
			if (oUIModel.getProperty("/filterError")) aTypeFilters.push(new Filter("MessageType", FilterOperator.EQ, "Error"));
			if (oUIModel.getProperty("/filterWarning")) aTypeFilters.push(new Filter("MessageType", FilterOperator.EQ, "Warning"));
			if (oUIModel.getProperty("/filterException")) aTypeFilters.push(new Filter("MessageType", FilterOperator.EQ, "Exception"));
			if (oUIModel.getProperty("/filterInformation")) aTypeFilters.push(new Filter("MessageType", FilterOperator.EQ, "Information"));
			if (aTypeFilters.length > 0) aFilters.push(new Filter(aTypeFilters, false)); // OR between types

			// Apply combined filters
			const oCombinedFilter = aFilters.length > 0 ? new Filter(aFilters, true) : null; // AND between global search and type filters
			oBinding.filter(oCombinedFilter, "Application");
			//Update Table Count
			this.updateTableCount();
        },

		/* 🚿 Clear All Filters */
		onClearAllFilters: function () {
			const oView = this.getView();
            const oUIModel = oView.getModel("ui");

            // Reset toggle buttons
            oUIModel.setProperty("/filterError", false);
            oUIModel.setProperty("/filterWarning", false);
            oUIModel.setProperty("/filterException", false);
            oUIModel.setProperty("/filterInformation", false);

            // Reset global search
            oUIModel.setProperty("/globalFilter", "");

            // Clear table binding filters
            const oTable = oView.byId("table");
            const oBinding = oTable.getBinding("rows");

			const aColumns = oTable.getColumns();
			for (let i = 0; i < aColumns.length; i++) {
				oTable.filter(aColumns[i], null);
			}

            oBinding.filter([]);
			//Update Table Count
			this.updateTableCount();
			// 🌀 Refresh model (ensures full data shown)
    		oTable.getModel().refresh(true);
		},

		/* 🔘 Toggle Cell Filtering 
		onToggleCellFilter: function (oEvent) {
			const bPressed = oEvent.getParameter("pressed");
            this.getView().getModel("ui").setProperty("/cellFilterOn", bPressed);
            // You can implement your cell filter logic here if needed
		},*/

		/* 🎨 Color formatter for MessageType */
		formatMessageTypeState: function(sType) {
			switch (sType) {
				case "Error":
				case "Exception":
					return "Error";      // Red
				case "Warning":
					return "Warning";    // Orange
				case "Information":
					return "Success";    // Green
				default:
					return "None";       // Default color
			}
		},

		/* 🧹 Clear Sorting Only */
		onClearSorting: function () {
			const oView = this.getView();
			const oTable = oView.byId("table");
			const oBinding = oTable.getBinding("rows");

			// Clear sorter bindings
			oBinding.sort([]);

			// Reset sort indicators on all columns
			const aColumns = oTable.getColumns();
			aColumns.forEach(col => col.setSorted(false));

			// Force UI refresh for JSONModel tables
			setTimeout(() => {
				oTable.getModel().refresh(true);
			}, 0);
			//Update Table Count
			this.updateTableCount();
		},

		/**
		 * Check if message text is long enough to show expand icon
		 */
		isMessageLong: function (sMessage) {
			return sMessage && sMessage.length > 60; // show icon only if longer than 80 chars
		},

		onShowFullMessage: function (oEvent) {
			const oContext = oEvent.getSource().getBindingContext();
			const sMessage = oContext.getProperty("Message");
			const sType = oContext.getProperty("MessageType");
			const sObjectId = oContext.getProperty("ObjectId");

			// Create the dialog if it doesn't exist
			if (!this._oMessageDialog) {
				this._oMessageDialog = new sap.m.Dialog({
					title: "Full Message",
					contentWidth: "500px",
					resizable: true,
					draggable: true,
					content: [
						new sap.m.VBox({
							width: "100%",
							items: [
								// 🎨 Message Type Badge
								new sap.m.ObjectStatus({
									text: "{/MessageType}",
									state: {
										path: "/MessageType",
										formatter: function (sType) {
											switch (sType) {
												case "Error":
												case "Exception":
													return "Error";
												case "Warning":
													return "Warning";
												case "Information":
													return "Success";
												default:
													return "None";
											}
										}
									}
								}).addStyleClass("messageTypeBadge"),

								// 🆔 Object ID
								new sap.m.ObjectAttribute({
									title: "Object ID",
									text: "{/ObjectId}"
								}),

								// 💬 Full Message
								new sap.m.Text({
									text: "{/Message}",
									wrapping: true
								}).addStyleClass("messageText")
							]
						}).addStyleClass("dialogInnerBox")
					],
					endButton: new sap.m.Button({
						text: "Close",
						press: function () {
							this._oMessageDialog.close();
						}.bind(this)
					})
				}).addStyleClass("sapUiContentPadding customDialog");
			}
			// Prepare a small JSON model for dialog binding
			const oDialogModel = new sap.ui.model.json.JSONModel({
				Message: sMessage,
				MessageType: sType,
				ObjectId: sObjectId
			});
			this._oMessageDialog.setModel(oDialogModel);

			this._oMessageDialog.open();
		},

		/* -------------------------------------------
		📤 EXPORT TO CSV
		-------------------------------------------- */
		/**
		 * Export currently filtered rows of sap.ui.table.Table to CSV
		 */
		onExportCSV: function () {
			const oTable = this.byId("table");
			if (!oTable) {
				sap.m.MessageToast.show("Table not found");
				return;
			}

			// binding for sap.ui.table.Table
			const oBinding = oTable.getBinding("rows");
			if (!oBinding) {
				sap.m.MessageToast.show("Table has no binding");
				return;
			}

			// Determine total filtered length
			const iTotal = oBinding.getLength();
			if (!iTotal || iTotal === 0) {
				sap.m.MessageToast.show("No data to export");
				return;
			}

			// Get all contexts for filtered data (0 .. length-1)
			// For server side bindings this may fetch only the loaded window; for JSONModel it's fine.
			const aContexts = oBinding.getContexts(0, iTotal);

			// Build list of visible columns and mapping to property paths
			const aVisibleCols = oTable.getColumns().filter(col => col.getVisible && col.getVisible());

			// For each column get header text and bound property path
			const aColsInfo = aVisibleCols.map(col => {
				// Header label (expecting sap.m.Label as in your view)
				let sHeader = "";
				const oLabel = col.getLabel && col.getLabel();
				if (oLabel && oLabel.getText) {
					sHeader = oLabel.getText();
				} else {
					// fallback to sortProperty or filterProperty
					sHeader = col.getSortProperty ? (col.getSortProperty() || col.getFilterProperty && col.getFilterProperty() || "") : "";
				}

				// Determine property path from template
				let sProp = null;
				const oTemplate = col.getTemplate && col.getTemplate();
				if (oTemplate) {
					// try common properties
					const aTry = ["text", "title", "value", "tooltip", "htmlText"];
					for (let i = 0; i < aTry.length && !sProp; i++) {
						const sPropName = aTry[i];
						try {
							const oBindInfo = oTemplate.getBindingInfo && oTemplate.getBindingInfo(sPropName);
							if (oBindInfo) {
								// bindingInfo can have 'parts' or 'path'
								if (oBindInfo.parts && oBindInfo.parts.length > 0 && oBindInfo.parts[0].path) {
									sProp = oBindInfo.parts[0].path;
								} else if (oBindInfo.path) {
									sProp = oBindInfo.path;
								}
							}
						} catch (e) { /* ignore */ }
					}

					// fallback: inspect all binding infos on template (first key)
					if (!sProp) {
						const oAllBind = oTemplate.mBindingInfos || oTemplate.getBindingInfo && oTemplate.getBindingInfo();
						if (oAllBind) {
							// mBindingInfos is object with keys => pick first with path
							for (const key in oAllBind) {
								if (Object.prototype.hasOwnProperty.call(oAllBind, key)) {
									const info = oAllBind[key];
									if (info && info.parts && info.parts[0] && info.parts[0].path) {
										sProp = info.parts[0].path;
										break;
									} else if (info && info.path) {
										sProp = info.path;
										break;
									}
								}
							}
						}
					}
				}

				// final fallback to column properties
				if (!sProp) {
					sProp = col.getFilterProperty ? col.getFilterProperty() : (col.getSortProperty ? col.getSortProperty() : "");
				}

				return {
					header: sHeader || "",
					property: sProp || ""
				};
			});

			// Build CSV header row
			const aHeaders = aColsInfo.map(c => (c.header || c.property || ""));
			const sSep = ",";
			let sCsv = aHeaders.join(sSep) + "\n";

			// Build rows
			aContexts.forEach(ctx => {
				const oRow = ctx.getObject();
				const aValues = aColsInfo.map(colInfo => {
					const sPath = colInfo.property;
					let v = "";

					if (sPath) {
						const aParts = sPath.split("/");
						let cur = oRow;
						for (let p = 0; p < aParts.length; p++) {
							if (cur == null) { cur = ""; break; }
							cur = cur[aParts[p]];
						}
						v = cur == null ? "" : cur;
					}

					v = ("" + v);

					// --- 💥 CUSTOM CLEANING RULES YOU WANT ---
					// 1) Replace double quotes with single quotes
					v = v.replace(/"/g, "'");

					// 2) Remove surrounding whitespace
					v = v.trim();

					// 3) NEVER wrap in quotes
					return v;
				});

				sCsv += aValues.join(sSep) + "\n";
			});

			// Add BOM for Excel (optional)
			const sBOM = "\uFEFF";
			const oBlob = new Blob([sBOM + sCsv], { type: "text/csv;charset=utf-8;" });

			// get object page ID dynamically
			var sCurrentPath = globalController.getView().getBindingContext().getPath();
			var sObjectId = globalController.getView().getModel().getProperty(sCurrentPath + "/Id") || "Unknown";
			// Remove leading zeros
			sObjectId = sObjectId.replace(/^0+/, '') || '0';

			// trigger download
			sap.ui.core.util.File.save(oBlob, `TransferReport_${sObjectId}`, "csv");
		},

		onExportExcel: function () {
			const oTable = this.byId("table");
			const oBinding = oTable.getBinding("rows");

			// ✔ export ALL filtered rows
			const aContexts = oBinding.getContexts(0, oBinding.getLength());

			// ✔ build dynamic columns
			const aColumns = oTable.getColumns().map(col => {
				const oLabel = col.getLabel();
				const sLabel = oLabel ? oLabel.getText() : "";

				const oTemplate = col.getTemplate();
				if (!oTemplate) return null;

				// ---- CASE 1: direct text binding ----
				const oDirect = oTemplate.getBindingInfo("text");
				if (oDirect && oDirect.parts && oDirect.parts[0].path) {
					return {
						label: sLabel,
						property: oDirect.parts[0].path,
						type: "string"
					};
				}

				// ---- CASE 2: MESSAGE COLUMN inside HBox ----
				if (oTemplate instanceof sap.m.HBox) {
					const aItems = oTemplate.getItems();
					for (let item of aItems) {
						const oBind = item.getBindingInfo && item.getBindingInfo("text");
						if (oBind) {
							return {
								label: sLabel,
								property: oBind.parts[0].path,
								type: "string"
							};
						}
					}
				}

				// no suitable binding → skip
				return null;
			}).filter(Boolean);


			// ✔ extract filtered data
			const aData = aContexts.map(ctx => {
				const oObj = ctx.getObject();
				const oRow = {};

				aColumns.forEach(col => {
					let val = oObj[col.property];

					if (typeof val === "string") {
						// remove " but keep text
						val = val.replace(/"/g, "'").trim();
					}

					oRow[col.property] = val;
				});

				return oRow;
			});


			// get object page ID dynamically
			var sCurrentPath = globalController.getView().getBindingContext().getPath();
			var sObjectId = globalController.getView().getModel().getProperty(sCurrentPath + "/Id") || "Unknown";
			// Remove leading zeros
			sObjectId = sObjectId.replace(/^0+/, '') || '0';

			// ✔ build Excel file
			const oSettings = {
				workbook: {
					columns: aColumns
				},
				dataSource: aData,
				fileName: `TransferReport_${sObjectId}`
			};

			const oSheet = new sap.ui.export.Spreadsheet(oSettings);
			oSheet.build().then(() => oSheet.destroy());
		}
	});
});