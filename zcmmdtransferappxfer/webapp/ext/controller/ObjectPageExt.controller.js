var globalController;

sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/m/SelectDialog",
    "sap/m/StandardListItem",
    "sap/ui/model/json/JSONModel"
], function (Controller, MessageToast, MessageBox, SelectDialog, StandardListItem, JSONModel) {
    'use strict';

    var globalID;
    var globalObjectId;
    var globalIFLOW;

    function onAfterSave(oEvent) {

        oEvent.saveEntityPromise.then(function (oResponse) {

            console.log('onAferSave');

            var sCurrentPath = globalController.getView().getBindingContext().getPath();

            //Extract values from Create
            var transferGuid = globalController.getView().getModel().getProperty(sCurrentPath + "/SapUuid");
            var transferId = globalController.getView().getModel().getProperty(sCurrentPath + "/Id");
            var iflowId = globalController.getView().getModel().getProperty(sCurrentPath + "/Iflow");
            var ObjectId = globalController.getView().getModel().getProperty(sCurrentPath + "/ObjectId");

            //Store all variables in XML
            var xmlString = `<Data><transferGuid>${transferGuid}</transferGuid><transferId>${transferId}</transferId><iflowId>${iflowId}</iflowId><ObjectId>${ObjectId}</ObjectId></Data>`;
            
            //
            var messageModel = globalController.getOwnerComponent().getModel("messageService");
            var bodyForService = {
                "Id": transferId,
                "Endpoint": 'comm_fiori_trigger',
                "Body": xmlString,
            }
            console.log("Service Body: " + JSON.stringify(bodyForService))
            globalID = transferId;
            globalObjectId = ObjectId;
            globalIFLOW = iflowId;

            messageModel.create("/MessageSet", bodyForService, {
                success: function (oData, response) {
                    console.log("OData response: " + JSON.stringify(oData));
                },
                error: function (oError) {
                    console.log("OData Error: " + JSON.stringify(oError));
                }
            });


            var formattedText = new sap.m.FormattedText("FormattedText", {
                htmlText: "<p>Transfer <strong>" + globalIFLOW + "</strong> started.</p> " +
                    "<p><strong>Transfer ID:</strong> " + globalID + ".</p>" +
                    "<p><strong>Object ID:</strong> " + globalObjectId + ".</p>"
            });

            MessageBox.show(formattedText, {
                icon: MessageBox.Icon.INFORMATION,
                title: "Transfer Information",
                actions: sap.m.MessageBox.Action.OK, // default
                emphasizedAction: sap.m.MessageBox.Action.OK, // default
                onClose: function (sAction) {
                    /*
                    var oCrossAppNavigator = sap.ushell.Container.getService("CrossApplicationNavigation");
                    oCrossAppNavigator.toExternal({
                        target: {
                            semanticObject: "",
                            action: "create"
                        }
                    });
                    */
                }
            });

        });
    }

    function decompressBase64(b64Data, format) {
        const binary = atob(b64Data);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
        return new Response(stream).text(); // returns Promise<string>
    }

    function ensureTransferReportModel() {
        // Put shared model on component so ANY view/controller can access it
        const oComp = globalController.getOwnerComponent();
        let m = oComp.getModel("transferReport");
        if (!m) {
            m = new JSONModel({});
            oComp.setModel(m, "transferReport");
        }
        return m;
    }

    function clearTransferReport(reportModel) {

        reportModel.setData({
            TransferReport: { ObjectCounts: { ObjectCount: [] }, Summaries: { Summary: [] } },
            TransferObjects: []
        });
    }

    function loadTransferReport(transferId) {
        const oComp = globalController.getOwnerComponent();
        const messageModel = oComp.getModel("messageService");
        const reportModel = ensureTransferReportModel();

        // ✅ 1) clear immediately to avoid showing previous object's data
        clearTransferReport(reportModel);

        const xmlString = `<Data><transferId>${transferId}</transferId></Data>`;
        const bodyForService = { Id: transferId, Endpoint: "message_fetch", Body: xmlString };

        return new Promise((resolve, reject) => {
            messageModel.create("/MessageSet", bodyForService, {
            async: true,
            success: async function (oData) {
                try {
                // basic validation of response
                if (!oData || !oData.MessageText) {
                    clearTransferReport(reportModel);
                    return reject(new Error("Server response missing MessageText"));
                }

                const text = await decompressBase64(oData.MessageText, "gzip");
                const json = JSON.parse(text);

                // ✅ 2) validate expected structure; otherwise clear + reject
                const ok =
                    json &&
                    Array.isArray(json.TransferObjects) &&
                    json.TransferReport &&
                    //json.TransferReport.ObjectCounts &&
                    json.TransferReport.Summaries;

                if (!ok) {
                    clearTransferReport(reportModel);
                    return reject(new Error("Invalid transfer report JSON structure"));
                }

                reportModel.setData(json);
                resolve(json);
                } catch (e) {
                clearTransferReport(reportModel);   // ✅ empty on parse/decompress error
                reject(e);
                }
            },
            error: function (oError) {
                clearTransferReport(reportModel);     // ✅ empty on OData error
                reject(oError);
            }
            });
        });
    }

    return {

        onInit: function () {
            console.log('onInit');
            this.extensionAPI.attachPageDataLoaded(this._onPageDataLoaded.bind(this));
            this.extensionAPI.getTransactionController().attachAfterSave(onAfterSave.bind(this));
            globalController = this;
        },

        _onPageDataLoaded: function (oEvent) {

            console.log('_onPageDataLoaded');

            //this returns true if you are currently on Creation page
            var oView = globalController.getView();
            var bIsCreationPending = oEvent.context.oSyncCreatePromise && oEvent.context.oSyncCreatePromise.isPending() || oEvent.context.bCreated;
            var bIsCreateMode = bIsCreationPending ? bIsCreationPending : false;

            //console.log('bIsCreateMode', bIsCreateMode);
            var oInputObjectId = oView.byId('com.sap.vocabularies.UI.v1.Identification::ObjectId::GroupElement');
            var oInputStatus = oView.byId('com.sap.vocabularies.UI.v1.Identification::Status::GroupElement');
            var oInputMessage = oView.byId('com.sap.vocabularies.UI.v1.Identification::Message::GroupElement');
            var oInputId = oView.byId('com.sap.vocabularies.UI.v1.Identification::Id::GroupElement');
            var oInputComments = oView.byId('com.sap.vocabularies.UI.v1.Identification::Comments::GroupElement');
            var oAdministrativeData = oView.byId('techData::FormGroup');

            //console.log('oAdministrativeData', oAdministrativeData);
            var downloadSection = oView.byId('AfterFacet::TransferSet::Id::Section');

            // hide in create mode, show in details
            oInputStatus.setVisible(!bIsCreateMode);
            oInputMessage.setVisible(!bIsCreateMode);
            oInputId.setVisible(!bIsCreateMode);
            downloadSection.setVisible(!bIsCreateMode);
            oAdministrativeData.setVisible(!bIsCreateMode);

            // edit and delete buttons
            var editButton = oView.byId("edit");
            var deleteButton = oView.byId("delete");

            editButton.setVisible(false);
            deleteButton.setVisible(false);

            var sCurrentPath = globalController.getView().getBindingContext().getPath();
            var transferId = globalController.getView().getModel().getProperty(sCurrentPath + "/Id");

            if (transferId) {
                sap.ui.getCore().getEventBus().publish("transferReport", "resetTableState");
                loadTransferReport(transferId).catch(function (e) {
                    console.log("Failed to load transfer report:", e);
                });
                }

            if (transferId) {
            loadTransferReport(transferId).catch(function (e) {
                console.log("Failed to load transfer report:", e);
            });
            }

        }

    };
});