
import User from './User.js';
import Dataset from './Dataset.js';
import DataRecord from './DataRecord.js';
import SavedAnalysis from './SavedAnalysis.js';

// A user can own many datasets.
User.hasMany(Dataset, {
  foreignKey: 'createdBy',
  as: 'datasets',
});

Dataset.belongsTo(User, {
  foreignKey: 'createdBy',
  as: 'owner',
});

// A dataset contains many records.
Dataset.hasMany(DataRecord, {
  foreignKey: 'datasetId',
  as: 'records',
});

DataRecord.belongsTo(Dataset, {
  foreignKey: 'datasetId',
  as: 'dataset',
});

// A user can save many analyses.
User.hasMany(SavedAnalysis, {
  foreignKey: 'createdBy',
  as: 'savedAnalyses',
});

SavedAnalysis.belongsTo(User, {
  foreignKey: 'createdBy',
  as: 'creator',
});

// A dataset can have many saved analyses.
Dataset.hasMany(SavedAnalysis, {
  foreignKey: 'datasetId',
  as: 'analyses',
});

SavedAnalysis.belongsTo(Dataset, {
  foreignKey: 'datasetId',
  as: 'dataset',
});

export {
  User,
  Dataset,
  DataRecord,
  SavedAnalysis,
};
