
import { DataTypes } from 'sequelize';
import { sequelize } from '../db.js';

const DataRecord = sequelize.define(
  'DataRecord',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },

    datasetId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'datasets',
        key: 'id',
      },
      onUpdate: 'CASCADE',
      onDelete: 'CASCADE',
    },

    timestamp: {
      type: DataTypes.DATE,
      allowNull: false,
    },

    category: {
      type: DataTypes.STRING(60),
      allowNull: false,
    },

    region: {
      type: DataTypes.STRING(80),
      allowNull: false,
    },

    value: {
      type: DataTypes.FLOAT,
      allowNull: false,
      validate: {
        isFloat: true,
        min: 0,
      },
    },

    metadata: {
      type: DataTypes.JSON,
      allowNull: true,
    },
  },
  {
    tableName: 'data_records',
    timestamps: true,
    indexes: [
      {
        fields: ['datasetId'],
      },
      {
        fields: ['datasetId', 'timestamp'],
      },
      {
        fields: ['datasetId', 'category'],
      },
      {
        name: 'idx_records_dataset_region_value',
        fields: ['datasetId', 'region', 'value'],
      },
    ],
  }
);

export default DataRecord;
